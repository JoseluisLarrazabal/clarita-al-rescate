import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Database } from "@clarita/shared";
import { createClient } from "@supabase/supabase-js";

// Con notación de punto: Metro solo reemplaza así las variables EXPO_PUBLIC_*.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/**
 * null si faltan las variables: createClient lanzaría al arrancar. Leer no crea sesión;
 * el almacenamiento es para la sesión que nacerá al publicar.
 */
export const supabase =
  url && key
    ? createClient<Database>(url, key, {
        auth: { storage: AsyncStorage, detectSessionInUrl: false },
        // Sin tope, una red colgada deja la pantalla cargando para siempre.
        db: { timeout: 15_000 },
      })
    : null;

/** Foto derivada del bucket público "photos". */
export const photoUrl = (path: string) => supabase?.storage.from("photos").getPublicUrl(path).data.publicUrl ?? null;
