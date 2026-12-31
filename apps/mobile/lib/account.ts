// Cuenta por código de correo, y su perfil. El correo no va a consola ni a rutas.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { isDeadSession, nextStep, parseWhatsapp, whatsappInput } from "@clarita/shared";
import type { Session } from "@supabase/supabase-js";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useSyncExternalStore } from "react";
import { z } from "zod";

import { send, withQueueIdle } from "./outbox";
import { queryClient, useOnline } from "./query";
import {
  hadAccount,
  isAccountToken,
  isSuspended,
  renewOrDrop,
  signOutLocal,
  supabase,
  unmarkAccount,
  unmarkSuspended,
  withTimeout,
} from "./supabase";

// --- Quién es ---

export type Account =
  /** `id`: el de la sesión anónima, si ya publicó algo sin cuenta. */
  | { status: "guest"; id?: string }
  /** "closed": había una cuenta y la sesión se cerró sin que la persona lo pidiera. */
  | { status: "closed" }
  /** Auth no renueva la sesión de una cuenta suspendida. Solo queda cerrar sesión. */
  | { status: "suspended" }
  /** `hadAccount`: el teléfono recuerda una cuenta. En "loading", undefined hasta leer la marca. */
  | { status: "loading"; hadAccount?: boolean }
  /** Hay una sesión guardada que ahora no se puede renovar. */
  | { status: "offline"; hadAccount: boolean }
  | { status: "account"; id: string; email: string };

let account: Account = { status: "loading" };
const listeners = new Set<() => void>();
let lastUser: string | undefined;

/** Nada del usuario anterior queda en la caché. */
function forgetUser() {
  queryClient.removeQueries({ queryKey: ["profile"] });
  queryClient.removeQueries({ queryKey: ["mine"] });
  queryClient.removeQueries({ queryKey: ["contacts"] });
  queryClient.removeQueries({ queryKey: ["matches"] });
}

function set(next: Account) {
  if (JSON.stringify(next) === JSON.stringify(account)) return;
  // También sin cerrar sesión: de anónima a una cuenta que ya existía cambia el usuario.
  if ("id" in next && next.id) {
    if (lastUser && next.id !== lastUser) forgetUser();
    lastUser = next.id;
  }
  if (next.status === "suspended") forgetUser();
  account = next;
  listeners.forEach((listener) => listener());
}

/** Puede escribir un aviso que exige cuenta: la tiene, o el teléfono la recuerda y Auth no puede decirlo aún. */
export const canWrite = (account: Account) =>
  account.status === "account" ||
  ((account.status === "offline" || account.status === "loading") && !!account.hadAccount);

const fromSession = (session: Session): Account =>
  isAccountToken(session.access_token)
    ? { status: "account", id: session.user.id, email: session.user.email ?? "" }
    : { status: "guest", id: session.user.id };

export async function readAccount() {
  if (!supabase) return set({ status: "guest" });
  // La marca se lee antes: sin señal y con el token vencido, Auth puede tardar 25 s en contestar.
  if (account.status === "loading") {
    const marked = await hadAccount().catch(() => false);
    if (account.status === "loading") set({ status: "loading", hadAccount: marked });
  }
  const { data, error } = await supabase.auth.getSession();
  // Después de getSession: es al renovar donde Auth lo dice (o deja de decirlo).
  if (await isSuspended()) return set({ status: "suspended" });
  if (data.session) return set(fromSession(data.session));
  const had = await hadAccount().catch(() => false);
  if (error && !isDeadSession(error)) set({ status: "offline", hadAccount: had });
  else set({ status: had ? "closed" : "guest" });
}

supabase?.auth.onAuthStateChange((event, session) => {
  if (session && account.status !== "suspended") return set(fromSession(session));
  if (event === "SIGNED_OUT") forgetUser();
  // Fuera del callback, que tiene el candado.
  setTimeout(() => void readAccount().catch(() => {}));
});

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useAccount() {
  const online = useOnline();
  useEffect(() => {
    void readAccount().catch(() => {});
  }, [online]);
  return useSyncExternalStore(subscribe, () => account);
}

/** La sesión puede morir con la pantalla abierta: lo privado se pide solo mientras siga siendo esa cuenta. */
export const useIsAccount = (userId: string | undefined) =>
  useSyncExternalStore(subscribe, () => account.status === "account" && account.id === userId);

// --- Entrar ---

const REQUEST_KEY = "clarita.entrar";
const UNREADABLE = { code: "cola_ilegible" };
// Lo que dura el código (supabase/config.jsonc, otp_expiry).
const CODE_MS = 3_600_000;

export const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email());

const codeRequest = z.object({
  email: z.string(),
  /** "link": el correo se suma a la sesión anónima. "signin": se entra o se crea la cuenta. */
  kind: z.enum(["link", "signin"]),
  /** Quién era cuando se pidió; si cambió, el código ya no corresponde. */
  from: z.string().nullable(),
  sentAt: z.number(),
});
export type CodeRequest = z.infer<typeof codeRequest>;

/** La sesión guardada. Lanza si no se puede saber (sin red con el token vencido). */
async function currentSession() {
  const { data, error } = await supabase!.auth.getSession();
  if (error && !data.session && !isDeadSession(error)) throw error;
  return data.session;
}

async function remember(request: Omit<CodeRequest, "sentAt">) {
  const sent = { ...request, sentAt: Date.now() };
  // Sin disco solo se pierde poder salir de la app y volver: el código ya está en camino.
  await AsyncStorage.setItem(REQUEST_KEY, JSON.stringify(sent)).catch(() => {});
  return sent;
}

export const forgetRequest = () => AsyncStorage.removeItem(REQUEST_KEY).catch(() => {});

/** El código que se está esperando, para seguir donde se dejó al volver de la app de correo. */
export async function pendingRequest(): Promise<CodeRequest | null> {
  try {
    const raw = await AsyncStorage.getItem(REQUEST_KEY);
    if (raw === null) return null;
    // La identidad no se mira aquí (sin red tardaría): la comprueba verifyCode.
    const request = codeRequest.parse(JSON.parse(raw));
    if (Date.now() - request.sentAt < CODE_MS) return request;
  } catch {
    // Está roto.
  }
  await forgetRequest();
  return null;
}

// Al arrancar: el correo no se queda guardado más de lo que dura su código.
void pendingRequest();

/**
 * Manda el código. Con sesión anónima lo suma al mismo usuario, que así conserva sus avisos.
 * "exists": ese correo es de otro usuario; entrar ahí es cambiar de identidad (signInCode).
 * "done": el correo ya era de esta sesión; no sale ningún código y la cuenta ya quedó lista.
 */
export async function requestCode(to: string): Promise<CodeRequest | "exists" | "done"> {
  const session = await currentSession();
  if (session && !isAccountToken(session.access_token)) {
    const update = () => supabase!.auth.updateUser({ email: to });
    let result = await update();
    if (isDeadSession(result.error)) {
      // Muerta de verdad (el usuario anónimo ya no existe): no hay nada que conservar.
      if (!(await renewOrDrop())) return signInCode(to);
      result = await update();
    }
    const { data, error } = result;
    if (!error && data.user.email === to) {
      // Se perdió la respuesta al verificar: basta renovar.
      if (!(await renewedAsAccount())) throw new Error("la sesión sigue anónima");
      // Un perdido puede estar esperando justo esta cuenta.
      void send();
      return "done";
    }
    if (!error) return remember({ email: to, kind: "link", from: session.user.id });
    if (error.code === "email_exists") return "exists";
    throw error;
  }
  return signInCode(to);
}

/** Código para entrar (o crear la cuenta). La sesión de ahora sigue hasta que se verifique. */
export async function signInCode(to: string): Promise<CodeRequest> {
  const session = await currentSession();
  const { error } = await supabase!.auth.signInWithOtp({ email: to });
  if (error) throw error;
  return remember({ email: to, kind: "signin", from: session?.user.id ?? null });
}

export const resendCode = (request: CodeRequest) =>
  request.kind === "link" ? requestCode(request.email) : signInCode(request.email);

async function renewedAsAccount() {
  const { data, error } = await supabase!.auth.refreshSession();
  if (error) throw error;
  return isAccountToken(data.session?.access_token);
}

async function verify(request: CodeRequest, token: string) {
  const { data, error } = await supabase!.auth.verifyOtp({
    email: request.email,
    token,
    type: request.kind === "link" ? "email_change" : "email",
  });
  if (error) {
    // Si se perdió la respuesta, el código ya está gastado pero el usuario ya es cuenta.
    const done =
      request.kind === "link" && error.code === "otp_expired" && (await renewedAsAccount().catch(() => false));
    // Al sumar el correo, Auth responde 500 si mientras tanto lo registró otro usuario.
    if (!done) throw request.kind === "link" && error.status === 500 ? { code: "otro_codigo" } : error;
  } else if (!isAccountToken(data.session?.access_token) && !(await renewedAsAccount())) {
    // Con un token anónimo la base seguiría rechazando todo lo de cuenta.
    throw new Error("la sesión sigue anónima");
  }
  await forgetRequest();
}

/**
 * "changed": la identidad ya no es la de cuando se pidió el código.
 * "pending": hay un aviso sin enviar y verificar cambiaría de usuario.
 */
export async function verifyCode(request: CodeRequest, token: string): Promise<"ok" | "changed" | "pending"> {
  const work = async (pending: boolean | null, needsAccount: boolean) => {
    const session = await currentSession();
    if ((session?.user.id ?? null) !== request.from) {
      await forgetRequest();
      return "changed" as const;
    }
    // Sumar el correo no cambia el id; sin sesión no hay identidad que perder. Un perdido en cola no salió
    // con la anónima: justo está esperando la cuenta. Con una cuenta sí: saldría con otro autor.
    const waiting = needsAccount && !isAccountToken(session?.access_token);
    if (pending !== false && !waiting && request.kind === "signin" && session) {
      if (pending === null) throw UNREADABLE;
      return "pending" as const;
    }
    await verify(request, token);
    return "ok" as const;
  };
  return withQueueIdle(work);
}

/** Solo en este teléfono. "pending": hay un aviso sin enviar y no se cambia de identidad. */
export function signOut(): Promise<"ok" | "pending"> {
  return withQueueIdle(async (pending) => {
    if (pending === null) throw UNREADABLE;
    if (pending) return "pending";
    // La marca se quita antes, para que salir a pedido no se vea como "se cerró".
    await unmarkAccount();
    const { error } = await signOutLocal();
    if (error && (await supabase!.auth.getSession()).data.session) throw error;
    // Al renovar mientras salía pudo volver a ponerse.
    await unmarkAccount();
    await unmarkSuspended();
    await forgetRequest();
    forgetUser();
    await readAccount();
    return "ok";
  });
}

/** La salida cuando no se puede volver a entrar: lo pendiente se envía sin cuenta. */
export async function continueWithoutAccount() {
  await unmarkAccount();
  await readAccount();
  void send();
}

export type Problem =
  | "codigo"
  | "rechazado"
  | "intentos"
  | "correos"
  | "correo"
  | "suspendida"
  | "disco"
  | "sinRed"
  | "falla";

/** Qué texto mostrar; el mensaje técnico no sale nunca. */
export function problemOf(error: unknown): Problem {
  const { code, status, message } = (error ?? {}) as { code?: string; status?: number; message?: string };
  if (code === "user_banned") return "suspendida";
  if (code === "otp_expired") return "codigo";
  if (code === "otro_codigo") return "rechazado";
  if (code === "cola_ilegible") return "disco";
  if (code === "over_email_send_rate_limit") return "correos";
  if (code === "over_request_rate_limit" || status === 429) return "intentos";
  if (code === "validation_failed" || code === "email_address_invalid") return "correo";
  // auth-js marca con 0 lo que no llegó; postgrest-js no pone código.
  if (status === 0 || message === "timeout") return "sinRed";
  return "falla";
}

// --- Perfil ---

const profile = z.object({ display_name: z.string().nullable(), whatsapp: z.string().nullable() });
export type Profile = z.infer<typeof profile>;

const COLUMNS = "display_name, whatsapp";

export async function fetchProfile(userId: string): Promise<Profile> {
  const { data, error, status } = await withTimeout((signal) =>
    supabase!.from("profiles").select(COLUMNS).eq("id", userId).abortSignal(signal).single(),
  );
  if (error) throw { code: error.code, status };
  return profile.parse(data);
}

export const useProfile = (userId: string) =>
  useQuery({ queryKey: ["profile", userId], enabled: useIsAccount(userId), queryFn: () => fetchProfile(userId) });

/**
 * Solo lo que la persona cambió: reescribir lo demás devolvería un número ya borrado desde otro teléfono.
 * `tried`: lo que ya se intentó guardar; pudo quedar guardado aunque fallara, así que vuelve a ir.
 * null: el número está mal escrito.
 */
export function profileChanges(
  before: Profile,
  name: string,
  whatsapp: string,
  tried: Partial<Profile> = {},
): Partial<Profile> | null {
  const changes: Partial<Profile> = {};
  if ("display_name" in tried || name !== (before.display_name ?? "")) changes.display_name = name.trim() || null;
  if ("whatsapp" in tried || whatsapp !== whatsappInput(before.whatsapp)) {
    const number = parseWhatsapp(whatsapp);
    if (number === null) return null;
    changes.whatsapp = number || null;
  }
  return changes;
}

export async function saveProfile(userId: string, values: Partial<Profile>) {
  if (Object.keys(values).length === 0) return;
  for (let tries = 1; ; tries++) {
    const { data, error, status } = await withTimeout((signal) =>
      supabase!.from("profiles").update(values).eq("id", userId).select(COLUMNS).abortSignal(signal).single(),
    );
    if (!error) return void queryClient.setQueryData(["profile", userId], profile.parse(data));
    // Un token viejo (o anónimo) se arregla renovándolo una vez.
    if (tries > 1 || nextStep({ code: error.code, status }) !== "refresh") throw { code: error.code, status };
    const renewed = await supabase!.auth.refreshSession();
    if (renewed.error) throw renewed.error;
  }
}
