// Cola de avisos sin publicar ("Vi un perrito" y "Perdí a mi perrito"): lo que se guarda en el teléfono
// hasta que la base confirma, y qué hacer con cada error (tabla de supabase/README.md).
import { z } from "zod";

import { dogColor, dogSex, dogSize } from "./enums";

export const HOURS_AGO = [0, 1, 3, 24] as const;
export const NOTE_MAX = 300;
// Los topes de la base (schema_v1 y publish_report).
export const PHOTOS_MAX = 5;
export const DOG_NAME_MAX = 60;
export const DESCRIPTION_MAX = 1000;
export const QUESTION_MAX = 200;

const common = {
  // El punto exacto (o el centro de la zona): la base publica solo la celda.
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  /** null = ubicación del teléfono. */
  zoneId: z.string().nullable(),
  seenAt: z.iso.datetime(),
  size: dogSize.nullable(),
  colors: z.array(dogColor),
  hasCollar: z.boolean().nullable(),
};

export const sightingDraft = z.object({
  ...common,
  kind: z.literal("sighted"),
  hoursAgo: z.literal(HOURS_AGO),
  note: z.string().max(NOTE_MAX),
});
export type SightingDraft = z.infer<typeof sightingDraft>;

export const lostDraft = z.object({
  ...common,
  kind: z.literal("lost"),
  name: z.string().max(DOG_NAME_MAX),
  description: z.string().max(DESCRIPTION_MAX),
  question: z.string().max(QUESTION_MAX),
  sex: dogSex.nullable(),
});
export type LostDraft = z.infer<typeof lostDraft>;
export type ReportDraft = SightingDraft | LostDraft;

const queuedPhoto = z.object({
  /** Nombre en la carpeta de la cola; cambia con cada foto, así corregir no pisa la anterior. */
  file: z.string().regex(/^[\w-]+\.jpg$/),
  /** Ruta en "originals"; se guarda antes de subir para que un reintento use la misma. */
  path: z.string().nullable(),
  uploaded: z.boolean(),
});

const queued = z.object({
  clientRef: z.uuid(),
  /** En el orden en que se publican: la primera es la portada. */
  photos: z.array(queuedPhoto).min(1).max(PHOTOS_MAX),
  /** Usuarios con los que se llamó a publish_report sin respuesta que diga que no quedó guardado. */
  triedBy: z.array(z.string()),
  /** La persona pidió descartarlo: ya no se publica, solo falta terminar de borrarlo. */
  discarding: z.boolean(),
  /** "fix" y "suspended" no se reintentan solos. "account": un perdido que espera a que la persona entre. */
  problem: z.enum(["later", "quota", "fix", "account", "suspended"]).nullable(),
});
export type Queued = z.infer<typeof queued>;

const pendingReport = z.discriminatedUnion("kind", [
  sightingDraft.extend(queued.shape),
  lostDraft.extend(queued.shape),
]);
export type Pending = z.infer<typeof pendingReport>;

/** null: el registro está roto y no se puede usar. */
export function parsePending(raw: string): Pending | null {
  try {
    return pendingReport.safeParse(JSON.parse(raw)).data ?? null;
  } catch {
    return null;
  }
}

export function publishArgs(item: Pending) {
  const description = (item.kind === "lost" ? item.description : item.note).trim();
  const name = item.kind === "lost" ? item.name.trim() : "";
  const question = item.kind === "lost" ? item.question.trim() : "";
  return {
    client_ref: item.clientRef,
    kind: item.kind,
    lat: item.lat,
    lng: item.lng,
    seen_at: item.seenAt,
    // Se llama recién con todas subidas; una sin ruta haría fallar la publicación entera (KR003).
    photo_paths: item.photos.map((photo) => photo.path as string),
    ...(item.size ? { size: item.size } : {}),
    ...(item.colors.length ? { colors: item.colors } : {}),
    ...(item.hasCollar === null ? {} : { has_collar: item.hasCollar }),
    ...(description ? { description } : {}),
    ...(name ? { name } : {}),
    ...(question ? { verification_question: question } : {}),
    ...(item.kind === "lost" && item.sex ? { sex: item.sex } : {}),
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
  | "account" // falta la cuenta: espera a que la persona entre
  | "suspended" // cuenta suspendida: definitivo, no se reintenta solo
  | "fix"; // definitivo: la persona corrige o descarta

/** Error de PostgREST (`code` + `status`), de Storage (`code` + `statusCode`), de Auth o de red. */
export function nextStep(error: unknown): Step {
  const { code, status, statusCode } = (error ?? {}) as ErrorShape;
  if (code === "KeyAlreadyExists" || statusCode === "409") return "exists";
  if (code === "KR001") return "quota";
  if (code === "KR003") return "reupload";
  // user_banned: Auth no renueva la sesión de una cuenta suspendida.
  if (code === "KR008" || code === "user_banned") return "suspended";
  if (code === "23503" || isDeadSession(error)) return "newSession";
  if (code === "KR002") return "account";
  if (["KR004", "22P02", "0A000"].includes(code as string)) return "fix";
  const http = Number(statusCode ?? status);
  if (http === 413 || http === 415) return "fix";
  if (code === "42501" || http === 401 || http === 403 || String(code).startsWith("PGRST30")) return "refresh";
  return "later";
}
