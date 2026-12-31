// Textos de la app. Fuente: docs/brand.md, sección "Microcopy es-BO".
import type { ContactRequest, MineProblem, MyReport, RequestProblem, Situation } from "@clarita/shared";

import type { Problem } from "./account";
import type { LocateProblem } from "./location";

/** Dígitos del código por correo (supabase/config.jsonc, otp_length). */
export const CODE_LENGTH = 8;

export const textos = {
  cercaVacio: "Todavía no hay avisos cerca. Si ves un perrito, sé la primera persona en ayudar.",
  permisoUbicacion: "Usamos tu ubicación para mostrarte los avisos cercanos. Los demás no la ven.",
  fallaCarga: "No pudimos cargar los avisos. Revisa tu conexión y vuelve a intentar.",
  fallaAviso: "No pudimos cargar el aviso. Revisa tu conexión y vuelve a intentar.",
  cercaVacioFiltrado: "No hay avisos con estos filtros.",
  yaNoEsta: "Este aviso ya no está disponible.",
  zonaAproximada: "Es una zona aproximada, nunca el punto exacto.",
  antiEstafa: "Nunca pagues por adelantado para recuperar a tu perrito.",
  antiEstafaFoto: "Pide una foto o un video de ahora antes de encontrarte.",
  antiEstafaLugar: "Encuéntrense en un lugar público y ve con alguien.",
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
  salirTrasFallarDetalle: "Puede que una parte ya se haya guardado. Revisa tu aviso.",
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
  enColaSuspendida: "Tu cuenta está suspendida. Tu aviso quedó guardado, pero no se puede publicar.",
  unoALaVez: "Primero envía o descarta este aviso: se guarda uno a la vez.",
  borradoPublicado: "Ese aviso ya se había publicado. Lo borramos.",
  perdido: "No pudimos recuperar el aviso que quedó sin enviar. Créalo de nuevo.",
  // --- Perdí a mi perrito ---
  perdi: "Perdí a mi perrito",
  perdiSinCuenta:
    "Para publicar a tu perrito perdido hace falta tu cuenta. Te mandamos un código al correo, sin contraseña.",
  fotos: "Fotos",
  fotosAyuda: "De 1 a 5. La primera es la portada. Para tomar una, te pedimos la cámara.",
  fotoNumero: (numero: number, total: number) => `Foto ${numero} de ${total}${numero === 1 ? ", portada" : ""}`,
  fotoPortada: (numero: number) => `La foto ${numero} es ahora la portada.`,
  fotoQuitada: (quedan: number) => `Foto quitada. ${quedan === 1 ? "Queda 1" : `Quedan ${quedan}`}.`,
  faltaFoto: "Agrega al menos una foto.",
  fallaronLasFotos: "No pudimos usar esas fotos. Puede que alguna no esté en el teléfono: prueba con otras.",
  algunasFotosFallaron: "No pudimos usar alguna de las fotos. Vuelve a elegirla.",
  permisoUbicacionPerdido:
    "Usamos tu ubicación para marcar dónde se perdió. Los demás solo ven una zona aproximada.",
  faltaLugarPerdido: "Indica dónde lo viste por última vez.",
  faltaFecha: "Indica cuándo lo viste por última vez.",
  fechaAyuda: "Día, mes y año. Por ejemplo: 09/12/2026.",
  fechaMal: "Escribe día, mes y año, como 09/12/2026. No puede ser una fecha futura ni anterior a 2020.",
  senasAyuda: "Lo ve cualquiera: no pongas tu teléfono ni tu dirección.",
  preguntaAyuda:
    "Sirve para saber si quien te escribe de verdad lo tiene. Por ejemplo: ¿Qué tiene en la oreja izquierda? Se ve en el aviso: no escribas la respuesta.",
  publicarPerdido: "Publicar aviso",
  publicadoPerdido: "Listo. Se verá en unos 15 minutos.",
  preparandoFoto: "Preparando la foto…",
  preparandoFotos: "Preparando las fotos…",
  revisandoCuenta: "Revisando tu cuenta…",
  perdidoSinCuenta: "Tu aviso quedó guardado. Para publicarlo hace falta tu cuenta.",
  seguirSinCuentaPerdidoDetalle:
    "Este teléfono deja de recordar tu cuenta. Tu aviso de perrito perdido no se publica sin ella: queda guardado hasta que entres o lo descartes.",
  misAvisosVacio: "Aquí vas a ver los avisos que publiques.",
  invitaEntrar:
    "Con una cuenta podrás publicar a tu perrito perdido y compartir tu WhatsApp solo con quien aceptes. Te mandamos un código al correo, sin contraseña.",
  entrarConCorreo: "Entrar con mi correo",
  entrarIntro: `Te mandamos un código de ${CODE_LENGTH} números a tu correo. No necesitas contraseña.`,
  enviarCodigo: "Enviarme el código",
  codigoEnviado: (correo: string) => `Escribe el código que mandamos a ${correo}. Si no llega, revisa el correo no deseado.`,
  entrar: "Entrar",
  reenviarCodigo: "Reenviar código",
  esperaReenvio: (segundos: number) => `Puedes pedir otro en ${segundos}\u00a0s.`,
  yaPuedesReenviar: "Ya puedes pedir otro código.",
  cambiarCorreo: "Cambiar correo",
  codigoIncompleto: `Escribe los ${CODE_LENGTH} números del código.`,
  entraste: "Listo, entraste a tu cuenta.",
  correoRegistrado: "Ese correo ya se usó antes",
  // No se afirma que haya una cuenta: también pasa si alguien solo pidió un código.
  correoRegistradoDetalle:
    "Puede que ya tengas una cuenta o que alguien haya pedido un código con él. Si sigues con este correo, los avisos que publicaste sin cuenta en este teléfono no pasan con él y ya no podrás cambiarlos ni borrarlos. Para conservarlos, usa otro correo.",
  entrarAEsaCuenta: "Seguir con este correo",
  sesionCerrada: "Tu sesión se cerró. Entra de nuevo para enviar tu aviso.",
  sesionCerradaSinAviso: "Tu sesión se cerró. Entra de nuevo para ver tu cuenta.",
  entrarDeNuevo: "Entrar de nuevo",
  avisoConLaCuenta: "Tu aviso sin enviar se publicará con la cuenta con la que entres.",
  seguirSinCuenta: "Seguir sin cuenta",
  seguirSinCuentaTitulo: "¿Seguir sin cuenta?",
  seguirSinCuentaDetalle:
    "Este teléfono deja de recordar tu cuenta. Si tienes un aviso sin enviar, se publica sin ella y no quedará en tus avisos.",
  pendienteBloquea: "Primero envía o descarta tu aviso sin enviar. Después puedes cambiar de cuenta o cerrar sesión.",
  identidadCambio: "Pasó algo en este teléfono desde que pediste el código. Pide uno nuevo.",
  quienVeWhatsapp: "Solo lo verá la persona que aceptes.",
  whatsappAyuda: "Celular de Bolivia, 8 números. De otro país, empieza con +. Para borrarlo, deja el campo vacío.",
  whatsappMal: "Escribe 8 números que empiecen en 6 o 7. De otro país, empieza con + y su código.",
  sinDato: "Sin agregar",
  guardar: "Guardar",
  perfilGuardado: "Guardamos tus datos.",
  cargandoPerfil: "Cargando tu perfil…",
  fallaPerfil: "No pudimos cargar tu perfil. Revisa tu conexión y vuelve a intentar.",
  cuentaSinSenal: "No hay señal. Veremos tu cuenta cuando vuelva.",
  cuentaSuspendida: "Tu cuenta está suspendida. No puedes publicar ni pedir contacto.",
  salirSuspendidaDetalle: "Este teléfono deja de mostrar tu cuenta. Mientras esté suspendida no podrás volver a entrar.",
  contactoSinSenal: "No hay señal. Podrás pedir contacto cuando vuelva.",
  fallaPropios: "No pudimos revisar si este aviso es tuyo. Revisa tu conexión y vuelve a intentar.",
  cerrarSesion: "Cerrar sesión",
  cerrarSesionTitulo: "¿Cerrar sesión?",
  cerrarSesionDetalle:
    "Este teléfono deja de mostrar tu cuenta. Tus avisos no se borran. Para volver a entrar te mandamos un código al correo.",
  // --- Mis avisos ---
  tusAvisos: "Tus avisos",
  tuAviso: "Tu aviso",
  editarAviso: "Editar aviso",
  volverMisAvisos: "Volver a Mis avisos",
  fotoNoLista: (nombre: string) => `${nombre}, la foto todavía no está lista`,
  volvioACasa: (nombre: string) => `¡${nombre} volvió a casa!`,
  marcarReunido: "Marcar como reunido",
  reunidoTitulo: "¿Marcar como reunido?",
  reunidoDetalle: "Reunido es final: el aviso deja de verse y no se puede reabrir.",
  reunidoConfirmar: "Sí, ya está en casa",
  cerrarAviso: "Cerrar aviso",
  cerraste: "Cerraste el aviso.",
  reabrirAviso: "Reabrir aviso",
  reabriste: "Reabriste el aviso.",
  borrarAviso: "Borrar aviso",
  borrarTitulo: "¿Borrar este aviso?",
  borrarDetalle: "Se borra con sus fotos y no se puede recuperar.",
  borrar: "Borrar",
  borraste: "Borraste el aviso.",
  cambiosGuardados: "Guardamos los cambios.",
  // --- ¿Es él? ---
  parecidos: "Perritos parecidos",
  appSugiere: "La app sugiere, tú decides.",
  sinParecidos: "Nada parecido por ahora.",
  parecidosNoActivo: "Los perritos parecidos se ven cuando tu aviso está publicado y activo.",
  fallaParecidos: "No pudimos cargar los perritos parecidos. Revisa tu conexión y vuelve a intentar.",
  parecidosSinSenal: "No hay señal. Los perritos parecidos se cargarán cuando vuelva.",
  cuantosParecidos: (n: number) => (n === 1 ? "1 perrito parecido." : `${n} perritos parecidos.`),
  comparar: "¿Es él?",
  tuPerrito: "Tu perrito",
  elDelAviso: "El del aviso",
  fotoDe: (quien: string) => `Foto: ${quien}`,
  sinFotoDe: (quien: string) => `${quien}: la foto todavía no está lista`,
  vistoLejos: (hace: string, distancia: string) => `Visto ${hace}, ${distancia} de donde se perdió.`,
  zonaDe: (zona: string) => `Zona aproximada: ${zona}`,
  esEl: "Es él",
  noEs: "No es",
  deshacer: "Deshacer",
  verAviso: "Ver el aviso",
  dijisteEsEl: "Dijiste que es él.",
  dijisteNoEs: "Dijiste que no es.",
  deshecho: "Deshecho.",
  siguienteParecido: "Dijiste que no es. Ahora ves otro perrito.",
  candidatoNoEsta: "Ese perrito ya no está disponible. Actualizamos la lista.",
  soloAvistamiento: "Es un avistamiento: no se le puede pedir contacto.",
  buscaPorAhi: "Busca por esa zona, pregunta a los vecinos y ve con alguien.",
  // --- Solicitud de contacto ---
  pedirContacto: "Pedir contacto",
  solicitudTitulo: "Solicitud de contacto",
  contactoSinCuenta: "Para pedir contacto hace falta tu cuenta.",
  contactoPerdido: "Cuéntale a su familia dónde lo viste o si está contigo.",
  contactoRefugio: "Cuenta por qué crees que es tu perrito.",
  tuMensaje: "Tu mensaje",
  mensajeAyuda: "Lo lee quien publicó el aviso. No pongas tu dirección.",
  preguntaDelAviso: "Pregunta de quien publicó",
  tuRespuesta: "Tu respuesta",
  faltaMensaje: "Escribe tu mensaje.",
  faltaRespuesta: "Responde la pregunta para enviar.",
  comoSigue:
    "Si acepta, podrás escribirle por WhatsApp. La app todavía no avisa: mira la respuesta en este aviso o en Mis avisos.",
  enviarSolicitud: "Enviar solicitud",
  solicitudEnviada: "Enviamos tu solicitud.",
  escribirWhatsapp: "Escribir por WhatsApp",
  whatsappNoDisponible: "Ya no se puede ver el número. Puede que el aviso esté cerrado o que ya no esté disponible.",
  fallaWhatsapp: "No pudimos abrir WhatsApp. Vuelve a intentar.",
  verMiAviso: "Ver mi aviso",
  fallaSolicitudes: "No pudimos cargar las solicitudes de contacto.",
  revisandoSolicitudes: "Revisando las solicitudes…",
  // --- Solicitudes recibidas ---
  solicitudes: "Solicitudes de contacto",
  sinSolicitudes: "Nadie te escribió todavía.",
  solicitudNumero: (n: number, hace: string) => `Solicitud ${n} · ${hace}`,
  loQueEscribio: "Lo que escribió",
  suRespuesta: "Su respuesta a tu pregunta",
  aceptar: "Aceptar",
  noAceptar: "No aceptar",
  aceptarSolicitud: (n: number) => `Aceptar la solicitud ${n}`,
  noAceptarSolicitud: (n: number) => `No aceptar la solicitud ${n}`,
  aceptarTitulo: (n: number) => `¿Aceptar la solicitud ${n}?`,
  aceptarDetalle: (numero: string) =>
    `Vas a compartir tu WhatsApp ${numero} con esta persona. Podrá guardarlo aunque cierres el aviso; la app dejará de mostrárselo.`,
  noAceptarTitulo: (n: number) => `¿No aceptar la solicitud ${n}?`,
  noAceptarDetalle: "Esta persona no verá tu WhatsApp y no podrá volver a pedirlo en este aviso.",
  aceptaste: "Aceptaste. Puede ver tu WhatsApp y escribirte.",
  noAceptaste: "No aceptada.",
  // Sin respuesta no se sabe si se guardó: nada de "vuelve a intentar".
  noSeSabeAceptada:
    "No nos llegó la respuesta: no sabemos si quedó aceptada. Desliza hacia abajo para ver cómo quedó.",
  noSeSabeNoAceptada:
    "No nos llegó la respuesta: no sabemos si quedó como no aceptada. Desliza hacia abajo para ver cómo quedó.",
  sinTexto: "No escribió nada legible.",
  faltaWhatsapp: "Agrega tu WhatsApp para poder aceptar. Solo lo verá la persona que aceptes.",
  agregarWhatsapp: "Agregar mi WhatsApp",
  responderInactivo: "Para responder, el aviso tiene que estar activo.",
  responderOculto: "El aviso está oculto por moderación: no se puede responder.",
  noRespondida: "No pudimos responder. Puede que la solicitud ya esté respondida o que el aviso esté oculto.",
  sinResponder: (n: number) =>
    n === 1 ? "1 solicitud de contacto sin responder." : `${n} solicitudes de contacto sin responder.`,
  tusSolicitudes: "Tus solicitudes de contacto",
  sinConfigurar: "Falta configurar EXPO_PUBLIC_SUPABASE_URL y EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY en apps/mobile/.env.",
};

export const problemaCuenta: Record<Problem, string> = {
  codigo: "El código no es correcto o ya venció. Revísalo o pide otro.",
  rechazado: "No pudimos confirmar ese código. Pide otro con «Reenviar código».",
  intentos: "Hiciste muchos intentos. Espera unos minutos y vuelve a probar.",
  correos: "Ya salió un correo hace poco o se llegó al límite. Espera unos minutos.",
  correo: "Revisa el correo: falta algo o está mal escrito.",
  suspendida: "Esta cuenta está suspendida: no se puede entrar.",
  disco: "No pudimos revisar si tienes un aviso sin enviar. Cierra la app, ábrela y vuelve a intentar.",
  sinRed: "No hay señal. Vuelve a intentar cuando tengas señal.",
  falla: "No pudimos completar. Vuelve a intentar en un momento.",
};

// En lugar de "Elige el lugar en el mapa": todavía no hay mapa.
export const problemaUbicacion: Record<LocateProblem, string> = {
  denied: "Sin permiso de ubicación. Elige tu zona de la lista.",
  blocked: "El permiso de ubicación está desactivado. Actívalo en los ajustes o elige tu zona de la lista.",
  off: "La ubicación del teléfono está apagada. Enciéndela o elige tu zona de la lista.",
  failed: "No pudimos encontrar tu ubicación. Vuelve a intentar o elige tu zona de la lista.",
};

export const problemaSolicitud: Record<RequestProblem, string> = {
  quota: "Enviaste 5 solicitudes de contacto en la última hora. Vuelve a probar más tarde.",
  suspended: "Tu cuenta está suspendida: no puedes pedir contacto.",
  exists: "Ya pediste contacto en este aviso.",
  closed: "No pudimos enviar tu solicitud. Puede que el aviso ya esté cerrado.",
  offline: problemaCuenta.sinRed,
  failed: problemaCuenta.falla,
};

/** Lo que ve quien pidió, en el aviso y en la lista. */
export const estadoSolicitud: Record<ContactRequest["status"], { corto: string; largo: string }> = {
  pending: { corto: "Tu solicitud: pendiente.", largo: "Tu solicitud está pendiente. Todavía no la respondieron." },
  accepted: { corto: "Tu solicitud: aceptada.", largo: "Aceptaron tu solicitud. Ya puedes escribirle por WhatsApp." },
  declined: {
    corto: "Tu solicitud: no aceptada.",
    largo: "No aceptaron tu solicitud. No se puede volver a pedir en este aviso.",
  },
};

const situaciones: Record<Exclude<Situation, "reunited">, string> = {
  hidden: "Oculto por moderación: nadie más lo ve. No se puede editar, cerrar ni borrar.",
  closed: "Lo cerraste. Nadie más lo ve.",
  waiting: "Todavía no se ve. Se verá en menos de 15 minutos.",
  waitingDelayed: "Todavía no se ve. Se verá en menos de 45 minutos: esperamos un rato para cuidar al perrito.",
  processing: "Publicado. La foto todavía se está procesando.",
  rejected: "Publicado. Hay una foto que no pudimos usar.",
  noDog: "Publicado. No vemos un perro en la foto.",
  published: "Publicado. Ya lo pueden ver.",
};

/** La frase de su situación; con el reencuentro, la única con exclamación de la app. */
export function fraseAviso({ kind, name }: Pick<MyReport, "kind" | "name">, situacion: Situation) {
  if (situacion !== "reunited") return situaciones[situacion];
  return textos.volvioACasa(name?.trim() || (kind === "lost" ? "Tu perrito" : "El perrito"));
}

export const problemaAviso: Record<MineProblem, string> = {
  quota: "Publicaste o reabriste 10 avisos en la última hora. Espera un poco y vuelve a intentar.",
  invalid: "Hay un dato que no se puede guardar. Revísalo y vuelve a intentar.",
  reunited: "Este aviso ya está como reunido: no se puede cambiar su estado.",
  suspended: "Tu cuenta está suspendida: no puedes hacer cambios.",
  denied: "No pudimos hacerlo. Puede que el aviso esté oculto o que tu sesión haya cambiado. Vuelve a intentar.",
  unchanged: "No pudimos hacerlo. Puede que el aviso ya no esté o que esté oculto. Revisa cómo quedó.",
  offline: problemaCuenta.sinRed,
  failed: problemaCuenta.falla,
};
