// Textos de la app. Fuente: docs/brand.md, sección "Microcopy es-BO".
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
  viUnPerrito: "Vi un perrito",
  permisoCamara: "Necesitamos la cámara para tomar la foto del perrito.",
  camaraNegada: "Puedes elegir una foto de tu galería.",
  fallaFoto: "No pudimos usar la foto. Vuelve a intentar o elige otra.",
  permisoUbicacionPublicar:
    "Usamos tu ubicación para mostrar dónde lo viste. Los demás solo ven una zona aproximada.",
  privacidadPublicar: "Los demás ven una zona aproximada, nunca el punto exacto.",
  buscandoUbicacion: "Buscando tu ubicación…",
  faltaLugar: "Para publicar, indica dónde lo viste.",
  publicar: "Publicar avistamiento",
  fallaGuardar: "No pudimos guardar tu aviso en el teléfono. Libera espacio y vuelve a intentar.",
  salirSinPublicar: "¿Salir sin publicar?",
  salirSinPublicarDetalle: "Se pierde lo que cargaste.",
  salirSinCambios: "¿Salir sin guardar los cambios?",
  salirSinCambiosDetalle: "Tu aviso queda como estaba.",
  descartarTitulo: "¿Descartar este aviso?",
  descartarDetalle: "Se borra de tu teléfono y no se publica.",
  descartarIntentadoDetalle: "Se borra de tu teléfono. Si ya se había publicado, intentamos borrarlo también.",
  descartando: "Descartando…",
  borradoSinSenal: "Lo borraremos cuando abras la app con señal.",
  borradoPendiente: "Todavía no pudimos borrarlo. Lo volvemos a intentar cuando abras la app.",
  borradoSinConfirmar:
    "Lo borramos de tu teléfono. Si ya se había publicado con tu sesión anterior, no podemos borrarlo.",
  enviando: "Enviando tu aviso…",
  publicado: "Listo. Se verá en unos 45 minutos: esperamos un rato para cuidar al perrito.",
  sinEnviar: "Tienes un aviso sin enviar.",
  enColaSinSenal: "No hay señal. Guardamos tu aviso y se subirá cuando abras la app con señal.",
  enColaFalla: "Tu aviso quedó guardado, pero no se pudo subir. Lo volvemos a intentar cuando abras la app.",
  enColaCupo:
    "Publicaste 10 avisos en la última hora. Tu aviso quedó guardado: se enviará cuando abras la app más tarde.",
  enColaCorregir: "No pudimos publicar tu aviso. Revisa los datos y vuelve a publicarlo, o descártalo.",
  unoALaVez: "Primero envía o descarta este aviso: se guarda uno a la vez.",
  borradoPublicado: "Ese aviso ya se había publicado. Lo borramos.",
  perdido: "No pudimos recuperar el aviso que quedó sin enviar. Créalo de nuevo.",
  sinConfigurar: "Falta configurar EXPO_PUBLIC_SUPABASE_URL y EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY en apps/mobile/.env.",
};

// En lugar de "Elige el lugar en el mapa": todavía no hay mapa.
export const problemaUbicacion: Record<LocateProblem, string> = {
  denied: "Sin permiso de ubicación. Elige tu zona de la lista.",
  blocked: "El permiso de ubicación está desactivado. Actívalo en los ajustes o elige tu zona de la lista.",
  off: "La ubicación del teléfono está apagada. Enciéndela o elige tu zona de la lista.",
  failed: "No pudimos encontrar tu ubicación. Vuelve a intentar o elige tu zona de la lista.",
};
