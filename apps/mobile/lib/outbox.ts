// Un aviso sin publicar a la vez: registro en AsyncStorage y fotos en la carpeta de documentos.
// Nada de aquí se registra en consola: el registro lleva el punto exacto.
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  isDeadSession,
  nextStep,
  parsePending,
  publishArgs,
  type Pending,
  type Queued,
  type ReportDraft,
  type Step,
} from "@clarita/shared";
import { onlineManager } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";

import { discardTemp } from "./photo";
import { refreshReports } from "./query";
import {
  assertNotSuspended,
  ensureSession,
  isAccountToken,
  isSuspended,
  renewOrDrop,
  sessionSettled,
  supabase,
  withTimeout,
} from "./supabase";

const KEY = "clarita.pendiente";
const UPLOAD_MS = 60_000;
// Cambiar de identidad espera lo que tarde una renovación con sus reintentos.
const SETTLE_MS = 30_000;

type State = {
  ready: boolean;
  item: Pending | null;
  sending: boolean;
  /** Algo que pasó solo y la persona todavía no vio. "unconfirmed": quizá quedó publicado. */
  notice: "sent" | "sentLost" | "deleted" | "unconfirmed" | "lost" | null;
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
export const photoFile = (name: string) => new File(folder(), name);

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

const update = (patch: Partial<Queued>) => inTurn(() => persist({ ...state.item!, ...patch }));

const setPhoto = (index: number, patch: Partial<Queued["photos"][number]>) =>
  update({ photos: state.item!.photos.map((photo, i) => (i === index ? { ...photo, ...patch } : photo)) });

// El registro y el aviso de lo que pasó cambian juntos: entre uno y otro no hay un estado vacío.
async function forget(notice: State["notice"]) {
  await AsyncStorage.removeItem(KEY);
  set({ item: null, notice });
  remove(folder());
  void refreshReports();
}

async function load() {
  const raw = await AsyncStorage.getItem(KEY);
  // Sin registro, una foto en la carpeta es de un guardado que no terminó.
  if (raw === null) return remove(folder());
  const item = parsePending(raw);
  if (item && (item.discarding || item.photos.every((photo) => photoFile(photo.file).exists))) set({ item });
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

/** El usuario de la sesión de cuenta. Un perdido no crea sesiones: sin cuenta espera a que la persona entre. */
async function accountId() {
  const { data, error } = await supabase!.auth.getSession();
  await assertNotSuspended();
  if (data.session && isAccountToken(data.session.access_token)) return data.session.user.id;
  if (error && !data.session && !isDeadSession(error)) throw error;
  throw { code: "KR002" };
}

async function deliver() {
  const client = supabase!;
  const userId = await withTimeout(state.item!.kind === "lost" ? accountId : ensureSession);

  // De a una y anotando cada subida: tras un corte solo suben las que faltan.
  for (let index = 0; index < state.item!.photos.length && !state.item!.discarding; index++) {
    // Sesión nueva o nombre gastado: ruta nueva.
    if (!state.item!.photos[index]!.path?.startsWith(`${userId}/`)) {
      await setPhoto(index, { path: `${userId}/${randomUUID()}.jpg`, uploaded: false });
    }
    const photo = state.item!.photos[index]!;
    if (photo.uploaded || state.item!.discarding) continue;
    const bytes = await photoFile(photo.file).arrayBuffer();
    const { error } = await withTimeout(
      () => client.storage.from("originals").upload(photo.path!, bytes, { contentType: "image/jpeg" }),
      UPLOAD_MS,
    );
    if (error && nextStep(error) !== "exists") throw error;
    await setPhoto(index, { uploaded: true });
  }

  const before = state.item!.triedBy;
  await update({ triedBy: [...new Set([...before, userId])] });
  // Descartado mientras se subía: no se publica.
  if (state.item!.discarding) return void (await update({ triedBy: before }));
  const { data, error, status } = await withTimeout((signal) =>
    client.rpc("publish_report", publishArgs(state.item!)).abortSignal(signal),
  );
  // Solo el id confirma: un 204 o un 200 vacío (un intermediario) no dicen que se guardó.
  if (!error && typeof data === "string" && data) return;
  // La función mira primero el client_ref: si contesta con un error propio, este usuario no lo tiene.
  if (error && /^(KR|22|0A)/.test(error.code)) {
    await update({ triedBy: state.item!.triedBy.filter((id) => id !== userId) });
  }
  throw { code: error?.code, status };
}

// Qué rehacer antes del segundo intento; los demás errores esperan al próximo envío.
async function recover(step: Step) {
  // "newSession" también renueva primero: bad_jwt no dice que la sesión haya muerto. Si nace otra
  // identidad, deliver pone la ruta nueva.
  if (step === "refresh" || step === "newSession") await withTimeout(renewOrDrop);
  // No se sabe cuál falló: todas con nombre nuevo.
  else if (step === "reupload") {
    await update({ photos: state.item!.photos.map((photo) => ({ ...photo, path: null, uploaded: false })) });
  }
  else return false;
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
        await forget(sent!.kind === "lost" ? "sentLost" : "sent");
      });
    } catch (error) {
      if (state.item!.discarding) return;
      const step = nextStep(error);
      if (tries < 2 && (await recover(step).catch(() => false))) continue;
      const problem =
        step === "quota" || step === "account" || step === "suspended"
          ? step
          : step === "fix" || step === "reupload"
            ? "fix"
            : "later";
      await update({ problem });
      return;
    }
  }
}

/** Termina un descarte. Si se llegó a llamar a publish_report, borra allá; si falla, queda marcado. */
async function finishDiscard() {
  const item = state.item!;
  let notice: State["notice"] = null;
  if (item.triedBy.length && supabase) {
    const client = supabase;
    const { data, error } = await withTimeout(() => client.auth.getSession());
    // Suspendida no se puede borrar allá: no hay con qué. Sin esto el descarte no terminaría y
    // no se podría cerrar sesión.
    const suspended = await isSuspended();
    if (error && !isDeadSession(error) && !suspended) throw error;
    const userId = suspended ? undefined : data.session?.user.id;
    if (userId) {
      const deletion = await withTimeout((signal) =>
        client.from("reports").delete().eq("client_ref", item.clientRef).select("id").abortSignal(signal),
      );
      if (deletion.error) throw deletion.error;
      if (deletion.data.length > 0) notice = "deleted";
    }
    // Se intentó con otra identidad: desde aquí no se puede saber ni borrar.
    if (!userId || item.triedBy.some((id) => id !== userId)) notice = "unconfirmed";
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
 * que recibe si hay un aviso sin enviar (null: no se pudo leer el disco) y si ese aviso exige cuenta.
 */
export async function withQueueIdle<T>(
  work: (pending: boolean | null, needsAccount: boolean) => Promise<T>,
): Promise<T> {
  const read = await loaded();
  while (running) await running.catch(() => {});
  const job = (async () => {
    // Un alta anónima que el envío dejó de esperar pisaría la cuenta nueva: si no termina, no se sigue.
    await withTimeout(sessionSettled, SETTLE_MS).catch(() => {
      // No es falta de señal: el "timeout" de `work` sí lo es y tiene que llegar tal cual.
      throw new Error("la cola sigue ocupada");
    });
    return work(read ? state.item !== null : null, state.item?.kind === "lost");
  })();
  running = job;
  try {
    return await job;
  } finally {
    running = null;
    void send();
  }
}

/** `manual` también reintenta lo que no se reintenta solo. */
export async function send(manual = false) {
  if (!(await loaded())) return;
  if (running) return void (await running.catch(() => {}));
  const item = state.item;
  const held = item?.problem === "fix" || item?.problem === "suspended";
  if (!item || (!item.discarding && (!supabase || (held && !manual)))) return;
  // Si ni siquiera se puede escribir en disco, queda como estaba y se reintenta después.
  await exclusive(attempt).catch(() => {});
}

/**
 * Guarda en disco y recién después intenta enviar. `correcting` es el client_ref del pendiente que se
 * corrige. false: hay otro pendiente y no se toca.
 */
export async function enqueue(draft: ReportDraft, photoUris: string[], correcting?: string) {
  if (!(await loaded())) throw new Error("no se pudo leer la cola");
  await running?.catch(() => {});
  const queued = await inTurn(async () => {
    const previous = state.item;
    if (previous && (previous.clientRef !== correcting || previous.discarding || previous.kind !== draft.kind)) {
      return false;
    }
    const clientRef = correcting ?? randomUUID();
    if (!previous) {
      remove(folder());
      folder().create({ intermediates: true });
    }
    const copies: File[] = [];
    const photos: Queued["photos"] = [];
    // Hasta que el registro nuevo esté escrito, las fotos anteriores y las temporales siguen donde estaban.
    try {
      for (const uri of photoUris) {
        let file = previous?.photos.find((photo) => photoFile(photo.file).uri === uri)?.file;
        if (!file) {
          file = `${randomUUID()}.jpg`;
          copies.push(photoFile(file));
          await new File(uri).copy(photoFile(file));
        }
        photos.push({ file, path: null, uploaded: false });
      }
      await persist({
        ...draft,
        clientRef,
        photos,
        triedBy: previous?.triedBy ?? [],
        discarding: false,
        problem: null,
      });
    } catch (error) {
      copies.forEach(remove);
      throw error;
    }
    photoUris.forEach(discardTemp);
    for (const old of previous?.photos ?? []) {
      if (!photos.some((photo) => photo.file === old.file)) remove(photoFile(old.file));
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
    const item = state.item ?? sent;
    if (item?.clientRef !== clientRef) return;
    const marked = { ...item, discarding: true };
    set({ notice: null });
    // Si el disco falla, la marca vale al menos mientras la app siga abierta.
    await persist(marked).catch(() => set({ item: marked }));
  });
  await running?.catch(() => {});
  await send();
}

/**
 * Antes de borrar un aviso ya publicado: su envío pendiente (la respuesta se perdió) lo volvería a
 * publicar. Lanza si no se puede saber si lo hay.
 */
export async function dropPending(clientRef: string) {
  if (!(await loaded())) throw new Error("no se pudo leer la cola");
  if (state.item?.clientRef === clientRef) await discard(clientRef);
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
