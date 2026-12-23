// Textos de "Cerca" y "Detalle del aviso". Fuente: docs/brand.md, sección "Microcopy es-BO".
import type { LocateProblem } from "./location";

export const textos = {
  cercaVacio: "Todavía no hay avisos cerca. Si ves un perrito, sé la primera persona en ayudar.",
  permisoUbicacion: "Usamos tu ubicación para mostrarte los avisos cercanos. Los demás no la ven.",
  fallaCarga: "No pudimos cargar los avisos. Revisa tu conexión y vuelve a intentar.",
  fallaAviso: "No pudimos cargar el aviso. Revisa tu conexión y vuelve a intentar.",
  cercaVacioFiltrado: "No hay avisos con estos filtros.",
  yaNoEsta: "Este aviso ya no está disponible.",
  zonaAproximada: "Es una zona aproximada, nunca el punto exacto.",
  antiEstafa: "Nunca pagues por adelantado para recuperar a tu perrito.",
  sinSenal: "No hay señal. Los avisos se cargarán cuando vuelva.",
  sinSenalAviso: "No hay señal. El aviso se cargará cuando vuelva.",
  sinSenalConDatos: "No hay señal. Puede que falten avisos nuevos.",
  sinSenalAvisoConDatos: "No hay señal. Puede que este aviso haya cambiado.",
  sinActualizar: "No pudimos actualizar.",
  verMas: "Ver más",
  atribucionZonas: "Zonas: © colaboradores de OpenStreetMap",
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
