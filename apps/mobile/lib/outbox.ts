// Un avistamiento sin publicar a la vez: registro en AsyncStorage y foto en la carpeta de documentos.
// Nada de aquí se registra en consola: el registro lleva el punto exacto.
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  isDeadSession,
  nextStep,
  parsePending,
  publishArgs,
  type Pending,
  type SightingDraft,
  type Step,
} from "@clarita/shared";
import { onlineManager } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";

import { discardTemp } from "./photo";
import { ensureSession, sessionSettled, supabase, withTimeout } from "./supabase";

const KEY = "clarita.pendiente";
const UPLOAD_MS = 60_000;
// Cambiar de identidad espera lo que tarde una renovación con sus reintentos.
const SETTLE_MS = 30_000;

type State = {
  ready: boolean;
  item: Pending | null;
  sending: boolean;
  /** Algo que pasó solo y la persona todavía no vio. "unconfirmed": quizá quedó publicado. */
  notice: "sent" | "deleted" | "unconfirmed" | "lost" | null;
};

let state: State = { ready: false, item: null, sending: false, notice: null };
const listeners = new Set<() => void>();
// Lo último enviado: si se confirma "Descartar" con la hoja abierta desde antes, hay que borrarlo allá.
let sent: Pending | null = null;

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

export const useOutbox = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );

const folder = () => new Directory(Paths.document, "pendiente");
// Solo se guarda el nombre: en iOS la ruta de la app cambia al actualizarla.
export const photoFile = (item: Pick<Pending, "photo">) => new File(folder(), item.photo);

function remove(file: File | Directory) {
  try {
    if (file.exists) file.delete();
  } catch {
    // Queda suelta hasta que se vacíe la carpeta.
  }
}

// Las escrituras del registro van en fila: cada una parte de lo que dejó la anterior y ninguna pisa a otra.
let writing: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const job = writing.then(work);
  writing = job.catch(() => {});
  return job;
}

async function persist(item: Pending) {
  await AsyncStorage.setItem(KEY, JSON.stringify(item));
  set({ item });
}

const update = (patch: Partial<Pending>) => inTurn(() => persist({ ...state.item!, ...patch }));

// El registro y el aviso de lo que pasó cambian juntos: entre uno y otro no hay un estado vacío.
async function forget(notice: State["notice"]) {
  await AsyncStorage.removeItem(KEY);
  set({ item: null, notice });
  remove(folder());
}

async function load() {
  const raw = await AsyncStorage.getItem(KEY);
  // Sin registro, una foto en la carpeta es de un guardado que no terminó.
  if (raw === null) return remove(folder());
  const item = parsePending(raw);
  if (item && (item.discarding || photoFile(item).exists)) set({ item });
  else await forget("lost");
}

let reading: Promise<boolean> | null = null;

/** false: no se pudo leer el disco. Mientras tanto no se envía ni se guarda nada encima. */
function loaded() {
  return (reading ??= load()
    .then(
      () => true,
      () => {
        reading = null;
        return false;
      },
    )
    .finally(() => set({ ready: true })));
}

async function deliver() {
  const client = supabase!;
  const userId = await withTimeout(ensureSession);
  // Sesión nueva o nombre gastado: ruta nueva.
  if (!state.item!.path?.startsWith(`${userId}/`)) {
    await update({ path: `${userId}/${randomUUID()}.jpg`, uploaded: false });
  }
  const item = state.item as Pending & { path: string };

  if (!item.uploaded && !state.item!.discarding) {
    const bytes = await photoFile(item).arrayBuffer();
    const { error } = await withTimeout(
      () => client.storage.from("originals").upload(item.path, bytes, { contentType: "image/jpeg" }),
      UPLOAD_MS,
    );
    if (error && nextStep(error) !== "exists") throw error;
    await update({ uploaded: true });
  }

  const tried = state.item!.publishTried;
  await update({ publishTried: true });
  // Descartado mientras se subía: no se publica.
  if (state.item!.discarding) return void (await update({ publishTried: tried }));
  const { data, error, status } = await withTimeout((signal) =>
    client.rpc("publish_report", publishArgs(item)).abortSignal(signal),
  );
  // Solo el id confirma: un 204 o un 200 vacío (un intermediario) no dicen que se guardó.
  if (!error && typeof data === "string" && data) return;
  // La función mira primero el client_ref: si contesta con un error propio, el aviso no existe.
  if (error && /^(KR|22|0A)/.test(error.code)) await update({ publishTried: false });
  throw { code: error?.code, status };
}

// Qué rehacer antes del segundo intento; los demás errores esperan al próximo envío.
async function recover(step: Step) {
  const { auth } = supabase!;
  if (step === "newSession") await withTimeout(() => auth.signOut({ scope: "local" }));
  else if (step === "refresh") {
    const { error } = await withTimeout(() => auth.refreshSession());
    if (error && nextStep(error) !== "newSession") throw error;
    if (error) await withTimeout(() => auth.signOut({ scope: "local" }));
  } else if (step !== "reupload") return false;
  if (step !== "refresh") await update({ path: null, uploaded: false });
  return true;
}

async function publishPending() {
  // Dos intentos como mucho: así un error que no se arregla no entra en bucle.
  for (let tries = 1; ; tries++) {
    try {
      await deliver();
      return await inTurn(async () => {
        // Descartado mientras se enviaba: no se da por terminado, lo borra `attempt`.
        if (state.item!.discarding) return;
        sent = state.item;
        await forget("sent");
      });
    } catch (error) {
      if (state.item!.discarding) return;
      const step = nextStep(error);
      if (tries < 2 && (await recover(step).catch(() => false))) continue;
      await update({ problem: step === "quota" ? "quota" : step === "fix" || step === "reupload" ? "fix" : "later" });
      return;
    }
  }
}

/** Termina un descarte. Si ya se llamó a publish_report, primero borra allá; si falla, queda marcado. */
async function finishDiscard() {
  const item = state.item!;
  let notice: State["notice"] = null;
  if (item.publishTried && supabase) {
    const client = supabase;
    const { data, error } = await withTimeout(() => client.auth.getSession());
    if (error && !isDeadSession(error)) throw error;
    const userId = data.session?.user.id;
    if (userId) {
      const deletion = await withTimeout((signal) =>
        client.from("reports").delete().eq("client_ref", item.clientRef).select("id").abortSignal(signal),
      );
      if (deletion.error) throw deletion.error;
      if (deletion.data.length > 0) notice = "deleted";
    }
    // Se intentó con otra identidad: desde aquí no se puede saber ni borrar.
    if (!notice && (!userId || (item.path && !item.path.startsWith(`${userId}/`)))) notice = "unconfirmed";
  }
  await inTurn(() => forget(notice));
}

async function attempt() {
  if (!state.item!.discarding) await publishPending();
  if (!state.item?.discarding) return;
  // Con un token que la base ya no acepta, "Volver a intentar" repetía el mismo 401 y trababa la cola.
  await finishDiscard().catch(async (error) => {
    if (nextStep(error) !== "refresh") throw error;
    await recover("refresh");
    await finishDiscard();
  });
}

let running: Promise<unknown> | null = null;

// Un solo trabajo sobre la cola a la vez.
function exclusive(work: () => Promise<void>) {
  set({ sending: true });
  const job = work().finally(() => {
    running = null;
    set({ sending: false });
  });
  running = job;
  return job;
}

/**
 * Para cambiar de identidad: espera a que la cola quede quieta y no deja enviar mientras dura `work`,
 * que recibe si hay un aviso sin enviar (null: no se pudo leer el disco).
 */
export async function withQueueIdle<T>(work: (pending: boolean | null) => Promise<T>): Promise<T> {
  const read = await loaded();
  while (running) await running.catch(() => {});
  const job = (async () => {
    // Un alta anónima que el envío dejó de esperar pisaría la cuenta nueva: si no termina, no se sigue.
    await withTimeout(sessionSettled, SETTLE_MS);
    return work(read ? state.item !== null : null);
  })().catch((error) => {
    throw error?.message === "timeout" ? new Error("la cola sigue ocupada") : error;
  });
  running = job;
  try {
    return await job;
  } finally {
    running = null;
    void send();
  }
}

/** `manual` también reintenta lo que espera corrección. */
export async function send(manual = false) {
  if (!(await loaded())) return;
  if (running) return void (await running.catch(() => {}));
  const item = state.item;
  if (!item || (!item.discarding && (!supabase || (item.problem === "fix" && !manual)))) return;
  // Si ni siquiera se puede escribir en disco, queda como estaba y se reintenta después.
  await exclusive(attempt).catch(() => {});
}

/**
 * Guarda en disco y recién después intenta enviar. `correcting` es el client_ref del pendiente que se
 * corrige. false: hay otro pendiente y no se toca.
 */
export async function enqueue(draft: SightingDraft, photoUri: string, correcting?: string) {
  if (!(await loaded())) throw new Error("no se pudo leer la cola");
  await running?.catch(() => {});
  const queued = await inTurn(async () => {
    const previous = state.item;
    if (previous && (previous.clientRef !== correcting || previous.discarding)) return false;
    const clientRef = correcting ?? randomUUID();
    const keeps = !!previous && photoUri === photoFile(previous).uri;
    const photo = keeps ? previous.photo : `${randomUUID()}.jpg`;
    const target = photoFile({ photo });
    if (!previous) {
      remove(folder());
      folder().create({ intermediates: true });
    }
    // Hasta que el registro nuevo esté escrito, la foto anterior y la temporal siguen donde estaban.
    try {
      if (!keeps) await new File(photoUri).copy(target);
      await persist({
        ...draft,
        clientRef,
        photo,
        path: null,
        uploaded: false,
        publishTried: previous?.publishTried ?? false,
        discarding: false,
        problem: null,
      });
    } catch (error) {
      if (!keeps) remove(target);
      throw error;
    }
    if (!keeps) {
      discardTemp(photoUri);
      if (previous) remove(photoFile(previous));
    }
    set({ notice: null });
    return true;
  });
  if (queued) void send(true);
  return queued;
}

/**
 * La marca se guarda antes de tocar la red, así el descarte sobrevive a un cierre o a la falta de
 * señal. Si mientras tanto se publicó, se borra también allá.
 */
export async function discard(clientRef: string) {
  if (!(await loaded())) return;
  await inTurn(async () => {
    const item = state.item ?? (sent && { ...sent, publishTried: true });
    if (item?.clientRef !== clientRef) return;
    const marked = { ...item, discarding: true };
    set({ notice: null });
    // Si el disco falla, la marca vale al menos mientras la app siga abierta.
    await persist(marked).catch(() => set({ item: marked }));
  });
  await running?.catch(() => {});
  await send();
}

export const dismissNotice = () => set({ notice: null });

// Solo con la app abierta: al arrancar, al volver al frente y al recuperar la señal.
void send();
AppState.addEventListener("change", (next) => {
  if (next === "active") void send();
});
onlineManager.subscribe((online) => {
  if (online) void send();
});
