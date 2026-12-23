// Cola de "Vi un perrito": lo que se guarda en el teléfono hasta que la base confirma, y qué hacer
// con cada error (tabla de supabase/README.md).
import { z } from "zod";

import { dogColor, dogSize } from "./enums";

export const HOURS_AGO = [0, 1, 3, 24] as const;
export const NOTE_MAX = 300;

export const sightingDraft = z.object({
  // El punto exacto (o el centro de la zona): la base publica solo la celda.
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  /** null = ubicación del teléfono. */
  zoneId: z.string().nullable(),
  hoursAgo: z.literal(HOURS_AGO),
  seenAt: z.iso.datetime(),
  size: dogSize.nullable(),
  colors: z.array(dogColor),
  hasCollar: z.boolean().nullable(),
  note: z.string().max(NOTE_MAX),
});
export type SightingDraft = z.infer<typeof sightingDraft>;

const pendingSighting = sightingDraft.extend({
  clientRef: z.uuid(),
  /** Nombre de la foto en la carpeta de la cola; cambia con cada foto, así corregir no pisa la anterior. */
  photo: z.string().regex(/^[\w-]+\.jpg$/),
  /** Ruta en "originals"; se guarda antes de subir para que un reintento use la misma. */
  path: z.string().nullable(),
  uploaded: z.boolean(),
  /** Se llamó a publish_report y no hubo respuesta que diga que no quedó guardado. */
  publishTried: z.boolean(),
  /** La persona pidió descartarlo: ya no se publica, solo falta terminar de borrarlo. */
  discarding: z.boolean(),
  /** "fix" no se reintenta solo. */
  problem: z.enum(["later", "quota", "fix"]).nullable(),
});
export type Pending = z.infer<typeof pendingSighting>;

/** null: el registro está roto y no se puede usar. */
export function parsePending(raw: string): Pending | null {
  try {
    return pendingSighting.safeParse(JSON.parse(raw)).data ?? null;
  } catch {
    return null;
  }
}

export function publishArgs(item: Pending & { path: string }) {
  const note = item.note.trim();
  return {
    client_ref: item.clientRef,
    kind: "sighted" as const,
    lat: item.lat,
    lng: item.lng,
    seen_at: item.seenAt,
    photo_paths: [item.path],
    ...(item.size ? { size: item.size } : {}),
    ...(item.colors.length ? { colors: item.colors } : {}),
    ...(item.hasCollar === null ? {} : { has_collar: item.hasCollar }),
    ...(note ? { description: note } : {}),
  };
}

// Errores de Auth que dicen que la sesión guardada ya no sirve. Cualquier otro puede ser pasajero:
// descartar una identidad anónima por una respuesta rara le haría perder sus avisos.
const DEAD_SESSION = [
  "bad_jwt",
  "refresh_token_already_used",
  "refresh_token_not_found",
  "session_expired",
  "session_not_found",
  "user_not_found",
];

type ErrorShape = { code?: unknown; name?: unknown; status?: unknown; statusCode?: unknown };

export function isDeadSession(error: unknown) {
  const { code, name } = (error ?? {}) as ErrorShape;
  return name === "AuthSessionMissingError" || DEAD_SESSION.includes(code as string);
}

export type Step =
  | "exists" // la foto ya estaba subida: seguir
  | "later" // sin red, tiempo agotado, 5xx, 429 o algo desconocido
  | "quota"
  | "reupload"
  | "refresh" // renovar el token; si la sesión murió, crear otra
  | "newSession"
  | "fix"; // definitivo: la persona corrige o descarta

/** Error de PostgREST (`code` + `status`), de Storage (`code` + `statusCode`), de Auth o de red. */
export function nextStep(error: unknown): Step {
  const { code, status, statusCode } = (error ?? {}) as ErrorShape;
  if (code === "KeyAlreadyExists" || statusCode === "409") return "exists";
  if (code === "KR001") return "quota";
  if (code === "KR003") return "reupload";
  if (code === "23503" || isDeadSession(error)) return "newSession";
  if (["KR002", "KR004", "22P02", "0A000"].includes(code as string)) return "fix";
  const http = Number(statusCode ?? status);
  if (http === 413 || http === 415) return "fix";
  if (code === "42501" || http === 401 || http === 403 || String(code).startsWith("PGRST30")) return "refresh";
  return "later";
}
