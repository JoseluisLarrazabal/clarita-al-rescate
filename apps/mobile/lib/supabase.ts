import AsyncStorage from "@react-native-async-storage/async-storage";
import { isDeadSession, type Database } from "@clarita/shared";
import { createClient } from "@supabase/supabase-js";
import { AppState } from "react-native";

// Con notación de punto: Metro solo reemplaza así las variables EXPO_PUBLIC_*.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/**
 * null si faltan las variables: createClient lanzaría al arrancar. Leer no crea sesión:
 * la anónima nace al publicar (ensureSession).
 */
export const supabase =
  url && key
    ? createClient<Database>(url, key, {
        auth: { storage: AsyncStorage, detectSessionInUrl: false },
      })
    : null;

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
  // Si no se pudo renovar por falta de red, la identidad sigue ahí: no se crea otra.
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

/** Foto derivada del bucket público "photos". */
export const photoUrl = (path: string) => supabase?.storage.from("photos").getPublicUrl(path).data.publicUrl ?? null;
