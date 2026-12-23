// Un avistamiento sin publicar a la vez: registro en AsyncStorage y foto en la carpeta de documentos.
// Nada de aquí se registra en consola: el registro lleva el punto exacto.
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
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
import { ensureSession, supabase } from "./supabase";

const KEY = "clarita.pendiente";
const CALL_MS = 15_000;
const UPLOAD_MS = 60_000;

type State = {
  ready: boolean;
  item: Pending | null;
  sending: boolean;
  /** Algo que pasó solo y la persona todavía no vio. */
  notice: "sent" | "deleted" | "lost" | null;
};

let state: State = { ready: false, item: null, sending: false, notice: null };
const listeners = new Set<() => void>();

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
export const photoFile = (item: Pick<Pending, "clientRef">) => new File(folder(), `${item.clientRef}.jpg`);

async function save(item: Pending) {
  await AsyncStorage.setItem(KEY, JSON.stringify(item));
  set({ item });
}

const update = (patch: Partial<Pending>) => save({ ...state.item!, ...patch });

// El registro y el aviso de lo que pasó cambian juntos: entre uno y otro no hay un estado vacío.
async function clear(notice: State["notice"] = null) {
  await AsyncStorage.removeItem(KEY);
  set({ item: null, notice });
  try {
    if (folder().exists) folder().delete();
  } catch {
    // Queda una foto suelta hasta el próximo aviso, que vacía la carpeta.
  }
}

async function load() {
  const raw = await AsyncStorage.getItem(KEY);
  if (raw === null) return;
  const item = parsePending(raw);
  if (item && photoFile(item).exists) set({ item });
  else await clear("lost");
}

const loaded = load()
  .catch(() => {})
  .finally(() => set({ ready: true }));

// El tope cubre hasta tener la respuesta entera. Lo que siga en vuelo no hace daño: la ruta y el
// client_ref son los mismos en el reintento.
async function withTimeout<T>(run: (signal: AbortSignal) => PromiseLike<T>, ms = CALL_MS): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      run(controller.signal),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error("timeout"));
        }, ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function deliver() {
  const client = supabase!;
  const userId = await withTimeout(ensureSession);
  // Sesión nueva o nombre gastado: ruta nueva.
  if (!state.item!.path?.startsWith(`${userId}/`)) {
    await update({ path: `${userId}/${randomUUID()}.jpg`, uploaded: false });
  }
  const item = state.item as Pending & { path: string };

  if (!item.uploaded) {
    const bytes = await photoFile(item).arrayBuffer();
    const { error } = await withTimeout(
      () => client.storage.from("originals").upload(item.path, bytes, { contentType: "image/jpeg" }),
      UPLOAD_MS,
    );
    if (error && nextStep(error) !== "exists") throw error;
    await update({ uploaded: true });
  }

  await update({ publishTried: true });
  const { error, status } = await withTimeout((signal) =>
    client.rpc("publish_report", publishArgs(item)).abortSignal(signal),
  );
  if (!error) return;
  // La función mira primero el client_ref: si contesta con un error propio, el aviso no existe.
  if (/^(KR|22|0A)/.test(error.code)) await update({ publishTried: false });
  throw { code: error.code, status };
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

async function attempt() {
  // Dos intentos como mucho: así un error que no se arregla no entra en bucle.
  for (let tries = 1; ; tries++) {
    try {
      await deliver();
      await clear("sent");
      return;
    } catch (error) {
      const step = nextStep(error);
      if (tries < 2 && (await recover(step).catch(() => false))) continue;
      await update({ problem: step === "quota" ? "quota" : step === "fix" || step === "reupload" ? "fix" : "later" });
      return;
    }
  }
}

let running: Promise<unknown> | null = null;

// Un solo trabajo sobre la cola a la vez: enviar y descartar no se pisan.
function exclusive<T>(work: () => Promise<T>): Promise<T> {
  set({ sending: true });
  const job = work().finally(() => {
    running = null;
    set({ sending: false });
  });
  running = job;
  return job;
}

/** `manual` también reintenta lo que espera corrección. */
export async function send(manual = false) {
  await loaded;
  if (running) return void (await running.catch(() => {}));
  if (!supabase || !state.item || (state.item.problem === "fix" && !manual)) return;
  // Si ni siquiera se puede escribir en disco, queda como estaba y se reintenta después.
  await exclusive(attempt).catch(() => {});
}

/** Guarda en disco y recién después intenta enviar. Con un pendiente, lo reemplaza (corrección). */
export async function enqueue(draft: SightingDraft, photoUri: string) {
  await loaded;
  await running?.catch(() => {});
  const previous = state.item;
  const clientRef = previous?.clientRef ?? randomUUID();
  const target = photoFile({ clientRef });

  if (!previous) {
    if (folder().exists) folder().delete();
    folder().create({ intermediates: true });
  }
  if (photoUri !== target.uri) {
    await new File(photoUri).copy(target, { overwrite: true });
    discardTemp(photoUri);
  }
  await save({
    ...draft,
    clientRef,
    path: null,
    uploaded: false,
    publishTried: previous?.publishTried ?? false,
    problem: null,
  });
  set({ notice: null });
  void send(true);
}

/**
 * "busy": se está enviando y no se toca. "unsure": quizá ya se publicó y no se pudo confirmar, así que
 * se conserva. Si ya estaba publicado, se borra también allá.
 */
export async function discard(): Promise<"done" | "busy" | "unsure"> {
  await loaded;
  if (running) return "busy";
  if (!state.item) return "done";
  return exclusive(async () => {
    const item = state.item!;
    let deleted = false;
    if (item.publishTried && supabase) {
      const client = supabase;
      const session = await withTimeout(() => client.auth.getSession());
      if (session.error) throw session.error;
      // Sin sesión no queda forma de llegar a ese aviso: solo se borra lo del teléfono.
      if (session.data.session) {
        const { data, error } = await withTimeout((signal) =>
          client.from("reports").delete().eq("client_ref", item.clientRef).select("id").abortSignal(signal),
        );
        if (error) throw error;
        deleted = data.length > 0;
      }
    }
    await clear(deleted ? "deleted" : null);
    return "done" as const;
  }).catch(() => "unsure" as const);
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
