// Textos de "Cerca" y "Detalle del aviso". Fuente: docs/brand.md, sección "Microcopy es-BO".
// Los de `propuesta` no están todavía en esa sección y esperan aprobación.
import type { LocateProblem } from "./location";

export const textos = {
  cercaVacio: "Todavía no hay avisos cerca. Si ves un perrito, sé la primera persona en ayudar.",
  permisoUbicacion: "Usamos tu ubicación para mostrar dónde lo viste. Los demás solo ven una zona aproximada.",
  fallaCarga: "No pudimos cargar los avisos. Revisa tu conexión y vuelve a intentar.",
  yaNoEsta: "Este aviso ya no está disponible.",
  zonaAproximada: "Los demás ven una zona aproximada, nunca el punto exacto.",
  antiEstafa: "Nunca pagues por adelantado para recuperar a tu perrito.",
};

export const propuesta = {
  sinSenal: "No hay señal. Los avisos se cargarán cuando vuelva.",
  sinSenalConDatos: "No hay señal. Puede que falten avisos nuevos.",
  sinActualizar: "No pudimos actualizar. Desliza hacia abajo para volver a intentar.",
  reintentar: "Volver a intentar",
  sinConfigurar: "Falta configurar EXPO_PUBLIC_SUPABASE_URL y EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY en apps/mobile/.env.",
};

// En lugar de "Elige el lugar en el mapa": todavía no hay mapa.
export const problemaUbicacion: Record<LocateProblem, string> = {
  denied: "Sin permiso de ubicación. Elige tu zona de la lista.",
  blocked: "El permiso de ubicación está desactivado. Actívalo en los ajustes o elige tu zona de la lista.",
  off: "La ubicación del teléfono está apagada. Enciéndela o elige tu zona de la lista.",
  failed: "No pudimos encontrar tu ubicación. Vuelve a intentar o elige tu zona de la lista.",
};
