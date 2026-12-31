import AsyncStorage from "@react-native-async-storage/async-storage";
import { isDeadSession, type Database } from "@clarita/shared";
import { createClient } from "@supabase/supabase-js";
import { AppState } from "react-native";

// Con notación de punto: Metro solo reemplaza así las variables EXPO_PUBLIC_*.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

const AUTH_MS = 15_000;
// Que este teléfono tiene una cuenta abierta. Ni correo ni id.
const ACCOUNT_KEY = "clarita.cuenta";
// Auth dijo que la cuenta está suspendida. Se borra al cerrar sesión o cuando Auth vuelve a dar un token.
const SUSPENDED_KEY = "clarita.suspendida";
// La persona está cerrando sesión.
let leaving = false;

/**
 * El fetch de toda la app; solo cambia lo de Auth.
 * - Tope de tiempo con el cuerpo incluido: un inicio de sesión colgado bloqueaba todo envío.
 * - auth-js borra la sesión ante casi cualquier error al renovar (429, 402, 403, proyecto pausado…), y
 *   con la identidad anónima se pierde el control de los avisos. Solo se le deja ver los errores que de
 *   verdad la matan; el resto le llega como 503, que reintenta sin borrar nada.
 * - Cuenta suspendida (`user_banned`): se anota y se le deja ver, así no reintenta.
 */
async function authFetch(input: RequestInfo | URL, init?: RequestInit) {
  const url = String(input);
  if (!url.includes("/auth/v1/")) return fetch(input, init);
  const renewing = url.includes("/auth/v1/token?grant_type=refresh_token");
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const request = async () => {
    const response = await fetch(input, { ...init, signal: controller.signal });
    const text = await response.text();
    const code = renewing && !response.ok ? errorCode(text) : undefined;
    if (code === "user_banned") await AsyncStorage.setItem(SUSPENDED_KEY, "1").catch(() => {});
    else if (renewing && !saysTheTruth(response.ok, text)) {
      return new Response("{}", { status: 503 });
    }
    if (response.ok && /\/auth\/v1\/(token|verify)/.test(url) && text.includes('"access_token"')) {
      await unmarkSuspended().catch(() => {});
    }
    return new Response(text || null, { status: response.status, headers: response.headers });
  };
  try {
    const response = await Promise.race([
      request(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error("timeout"));
        }, AUTH_MS);
      }),
    ]);
    if (!(renewing && leaving && response.status === 503)) return response;
  } catch (error) {
    if (!(renewing && leaving)) throw error;
  } finally {
    clearTimeout(timer);
  }
  // Saliendo y sin poder renovar: se da por muerta y auth-js la borra ya, sin sus 25 s de reintentos.
  return new Response('{"code":"refresh_token_not_found"}', { status: 400 });
}

function errorCode(text: string): unknown {
  try {
    const body = JSON.parse(text);
    // GoTrue manda el código en `code` o, en el formato viejo, en `error_code` (y `code` es el HTTP).
    return typeof body.code === "string" ? body.code : body.error_code;
  } catch {
    return undefined;
  }
}

/** Una renovación que trae token, o un error que dice que la sesión ya no sirve. */
function saysTheTruth(ok: boolean, text: string) {
  if (!ok) return isDeadSession({ code: errorCode(text) });
  try {
    return !!JSON.parse(text).access_token;
  } catch {
    return false;
  }
}

/**
 * null si faltan las variables: createClient lanzaría al arrancar. Leer no crea sesión:
 * la anónima nace al publicar (ensureSession).
 */
export const supabase =
  url && key
    ? createClient<Database>(url, key, {
        auth: { storage: AsyncStorage, detectSessionInUrl: false },
        global: { fetch: authFetch },
      })
    : null;

/**
 * Para leer avisos públicos, siempre sin sesión: buscar no espera a que se renueve el token (con un 429
 * eran 25 s) y la zona que se busca no llega al servidor junto con la identidad.
 */
export const reader =
  url && key ? createClient<Database>(url, key, { accessToken: async () => key }) : null;

/** Lo mismo que mira la base (private.is_account): el claim del token, no el objeto del usuario. */
export function isAccountToken(token: string | undefined) {
  try {
    const payload = token!.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload)).is_anonymous === false;
  } catch {
    return false;
  }
}

const markAccount = () => AsyncStorage.setItem(ACCOUNT_KEY, "1").catch(() => {});
export const unmarkAccount = () => AsyncStorage.removeItem(ACCOUNT_KEY);
/** Lanza si no se puede leer. */
export const hadAccount = async () => (await AsyncStorage.getItem(ACCOUNT_KEY)) !== null;

export const unmarkSuspended = () => AsyncStorage.removeItem(SUSPENDED_KEY);
export const isSuspended = () =>
  AsyncStorage.getItem(SUSPENDED_KEY).then(
    (mark) => mark !== null,
    () => false,
  );
/** Suspendida no se envía nada ni se crea otra identidad: el error dice lo mismo que Auth. */
export async function assertNotSuspended() {
  if (await isSuspended()) throw Object.assign(new Error("cuenta suspendida"), { code: "user_banned" });
}

// También al leer una sesión guardada de antes de que existiera la marca.
supabase?.auth.onAuthStateChange((_, session) => (isAccountToken(session?.access_token) ? markAccount() : undefined));

/** Cerrar sesión en este teléfono porque la persona lo pide; sin red también es inmediato. */
export async function signOutLocal() {
  leaving = true;
  try {
    return await supabase!.auth.signOut({ scope: "local" });
  } finally {
    leaving = false;
  }
}

/**
 * Auth rechazó el token. bad_jwt puede ser solo el token (reloj, firma) con la sesión viva: se renueva, y
 * solo si la renovación la da por muerta se suelta. true: renovada. Un fallo pasajero se lanza.
 */
export async function renewOrDrop() {
  const { error } = await supabase!.auth.refreshSession();
  if (!error) return true;
  if (!isDeadSession(error)) throw error;
  await supabase!.auth.signOut({ scope: "local" });
  return false;
}

// En React Native auth-js no sabe si la app está visible y renovaría el token también en segundo plano.
if (supabase) {
  AppState.addEventListener("change", (state) => {
    if (state === "active") void supabase.auth.startAutoRefresh();
    else void supabase.auth.stopAutoRefresh();
  });
}

let ensuring: Promise<string> | null = null;

/** Id del usuario; crea la sesión anónima si no hay ninguna ni hubo cuenta. Nunca dos a la vez. */
export function ensureSession(): Promise<string> {
  return (ensuring ??= findOrCreate().finally(() => {
    ensuring = null;
  }));
}

/** Se cumple cuando no queda ningún ensureSession en marcha, aunque quien lo llamó ya no espere. */
export const sessionSettled = () => ensuring?.then(Boolean, Boolean) ?? Promise.resolve(true);

async function findOrCreate(): Promise<string> {
  if (!supabase) throw new Error("sin configurar");
  const { data, error } = await supabase.auth.getSession();
  await assertNotSuspended();
  if (data.session) {
    if (isAccountToken(data.session.access_token)) await markAccount();
    return data.session.user.id;
  }
  // Si no se pudo renovar (sin red, límite, servidor caído), la identidad sigue ahí: no se crea otra.
  if (error && !isDeadSession(error)) throw error;
  // La cuenta se cerró sola: no se sigue como anónima sin preguntar. Sin poder leerlo, tampoco.
  if (await hadAccount()) throw new Error("la sesión de la cuenta se cerró");
  const created = await supabase.auth.signInAnonymously();
  if (created.error || !created.data.user) throw created.error ?? new Error("sin usuario");
  return created.data.user.id;
}

// El tope cubre hasta tener la respuesta entera. Subir o publicar puede seguir en vuelo sin daño (la ruta
// y el client_ref son los mismos en el reintento); un alta anónima no: ver sessionSettled.
export async function withTimeout<T>(run: (signal: AbortSignal) => PromiseLike<T>, ms = 15_000): Promise<T> {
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

/** Foto derivada del bucket público "photos". */
export const photoUrl = (path: string) => supabase?.storage.from("photos").getPublicUrl(path).data.publicUrl ?? null;
