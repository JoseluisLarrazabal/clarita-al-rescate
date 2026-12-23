import AsyncStorage from "@react-native-async-storage/async-storage";
import { isDeadSession, type Database } from "@clarita/shared";
import { createClient } from "@supabase/supabase-js";
import { AppState } from "react-native";

// Con notación de punto: Metro solo reemplaza así las variables EXPO_PUBLIC_*.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

const AUTH_MS = 15_000;

/**
 * El fetch de toda la app; solo cambia lo de Auth.
 * - Tope de tiempo con el cuerpo incluido: un inicio de sesión colgado bloqueaba todo envío.
 * - auth-js borra la sesión ante casi cualquier error al renovar (429, 402, 403, proyecto pausado…), y
 *   con la identidad anónima se pierde el control de los avisos. Solo se le deja ver los errores que de
 *   verdad la matan; el resto le llega como 503, que reintenta sin borrar nada.
 */
async function authFetch(input: RequestInfo | URL, init?: RequestInit) {
  const url = String(input);
  if (!url.includes("/auth/v1/")) return fetch(input, init);
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const request = async () => {
    const response = await fetch(input, { ...init, signal: controller.signal });
    const text = await response.text();
    if (url.includes("/auth/v1/token?grant_type=refresh_token") && !saysTheTruth(response.ok, text)) {
      return new Response("{}", { status: 503 });
    }
    return new Response(text || null, { status: response.status, headers: response.headers });
  };
  try {
    return await Promise.race([
      request(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error("timeout"));
        }, AUTH_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Una renovación que trae token, o un error que dice que la sesión ya no sirve. */
function saysTheTruth(ok: boolean, text: string) {
  try {
    const body = JSON.parse(text);
    if (ok) return !!body.access_token;
    // GoTrue manda el código en `code` o, en el formato viejo, en `error_code` (y `code` es el HTTP).
    return isDeadSession({ code: typeof body.code === "string" ? body.code : body.error_code });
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

// En React Native auth-js no sabe si la app está visible y renovaría el token también en segundo plano.
if (supabase) {
  AppState.addEventListener("change", (state) => {
    if (state === "active") void supabase.auth.startAutoRefresh();
    else void supabase.auth.stopAutoRefresh();
  });
}

let signing: Promise<string> | null = null;

/** Id del usuario; crea la sesión anónima si no hay ninguna. Nunca dos a la vez. */
export async function ensureSession(): Promise<string> {
  if (!supabase) throw new Error("sin configurar");
  const { data, error } = await supabase.auth.getSession();
  if (data.session) return data.session.user.id;
  // Si no se pudo renovar (sin red, límite, servidor caído), la identidad sigue ahí: no se crea otra.
  if (error && !isDeadSession(error)) throw error;
  signing ??= supabase.auth
    .signInAnonymously()
    .then(({ data, error }) => {
      if (error || !data.user) throw error ?? new Error("sin usuario");
      return data.user.id;
    })
    .finally(() => {
      signing = null;
    });
  return signing;
}

// El tope cubre hasta tener la respuesta entera. Lo que siga en vuelo no hace daño: la ruta y el
// client_ref son los mismos en el reintento.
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
