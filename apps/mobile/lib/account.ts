// Cuenta por código de correo, y su perfil. El correo no va a consola ni a rutas.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { isDeadSession, nextStep } from "@clarita/shared";
import type { Session } from "@supabase/supabase-js";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useSyncExternalStore } from "react";
import { z } from "zod";

import { withQueueIdle } from "./outbox";
import { queryClient, useOnline } from "./query";
import { supabase, withTimeout } from "./supabase";

/** Lo mismo que mira la base (private.is_account): el claim del token, no el objeto del usuario. */
function isAccountToken(token: string | undefined) {
  try {
    const payload = token!.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload)).is_anonymous === false;
  } catch {
    return false;
  }
}

// --- Quién es ---

export type Account =
  /** "offline": hay una sesión guardada que ahora no se puede renovar; no se sabe de quién es. */
  { status: "loading" | "offline" | "guest" } | { status: "account"; id: string; email: string };

let account: Account = { status: "loading" };
const listeners = new Set<() => void>();

function set(next: Account) {
  if (JSON.stringify(next) === JSON.stringify(account)) return;
  account = next;
  listeners.forEach((listener) => listener());
}

const fromSession = (session: Session): Account =>
  isAccountToken(session.access_token)
    ? { status: "account", id: session.user.id, email: session.user.email ?? "" }
    : { status: "guest" };

async function readAccount() {
  if (!supabase) return set({ status: "guest" });
  const { data, error } = await supabase.auth.getSession();
  if (data.session) set(fromSession(data.session));
  else set({ status: error && !isDeadSession(error) ? "offline" : "guest" });
}

supabase?.auth.onAuthStateChange((event, session) => {
  if (session) return set(fromSession(session));
  // Sin sesión y sin cierre: puede ser que no se pudo renovar. Fuera del callback, que tiene el candado.
  if (event !== "SIGNED_OUT") return void setTimeout(() => void readAccount().catch(() => {}));
  queryClient.removeQueries({ queryKey: ["profile"] });
  set({ status: "guest" });
});

export function useAccount() {
  const online = useOnline();
  useEffect(() => {
    void readAccount().catch(() => {});
  }, [online]);
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => account,
  );
}

// --- Entrar ---

const REQUEST_KEY = "clarita.entrar";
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
    const request = codeRequest.parse(JSON.parse((await AsyncStorage.getItem(REQUEST_KEY))!));
    // Sin poder leer la sesión se sigue: al verificar se vuelve a comprobar.
    const from = await currentSession().then(
      (session) => session?.user.id ?? null,
      () => request.from,
    );
    if (from === request.from && Date.now() - request.sentAt < CODE_MS) return request;
  } catch {
    // No hay, o está roto.
  }
  await forgetRequest();
  return null;
}

/**
 * Manda el código. Con sesión anónima lo suma al mismo usuario, que así conserva sus avisos.
 * "exists": ese correo es de otro usuario; entrar ahí es cambiar de identidad (signInCode).
 */
export async function requestCode(to: string): Promise<CodeRequest | "exists"> {
  const session = await currentSession();
  if (session && !isAccountToken(session.access_token)) {
    const { data, error } = await supabase!.auth.updateUser({ email: to });
    // Ya lo tenía (se perdió la respuesta al verificar): no llega ningún código, basta renovar.
    if (!error && data.user.email === to) await supabase!.auth.refreshSession();
    if (!error) return remember({ email: to, kind: "link", from: session.user.id });
    if (error.code === "email_exists") return "exists";
    if (nextStep(error) !== "newSession") throw error;
    // El usuario anónimo ya no existe: no hay nada que conservar.
    await supabase!.auth.signOut({ scope: "local" });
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
  const { data } = await supabase!.auth.refreshSession();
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
    const done = request.kind === "link" && error.code === "otp_expired" && (await renewedAsAccount());
    if (!done) throw error;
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
  const work = async (pending: boolean) => {
    const session = await currentSession();
    if ((session?.user.id ?? null) !== request.from) {
      await forgetRequest();
      return "changed" as const;
    }
    // Sumar el correo no cambia el id; sin sesión no hay identidad que perder.
    if (pending && request.kind === "signin" && session) return "pending" as const;
    await verify(request, token);
    return "ok" as const;
  };
  return withQueueIdle(work);
}

/** Solo en este teléfono. "pending": hay un aviso sin enviar y no se cambia de identidad. */
export function signOut(): Promise<"ok" | "pending"> {
  return withQueueIdle(async (pending) => {
    if (pending) return "pending";
    // auth-js borra la sesión local antes de avisar al servidor: sin red también se sale.
    const { error } = await supabase!.auth.signOut({ scope: "local" });
    if (error && (await supabase!.auth.getSession()).data.session) throw error;
    await forgetRequest();
    queryClient.removeQueries({ queryKey: ["profile"] });
    return "ok";
  });
}

export type Problem = "codigo" | "intentos" | "correos" | "correo" | "sinRed" | "falla";

/** Qué texto mostrar; el mensaje técnico no sale nunca. */
export function problemOf(error: unknown): Problem {
  const { code, status, message } = (error ?? {}) as { code?: string; status?: number; message?: string };
  if (code === "otp_expired") return "codigo";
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
  useQuery({ queryKey: ["profile", userId], queryFn: () => fetchProfile(userId) });

export async function saveProfile(userId: string, values: Profile) {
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
