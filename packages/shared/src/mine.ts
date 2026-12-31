// Avisos propios: lo que devuelven las tablas por RLS y la lógica pura de "Mis avisos".
import { z } from "zod";

import { processStatus, reportKind, reportStatus, type DogColor, type DogSex, type DogSize } from "./enums";
import { reportDetail } from "./reports";

const timestamp = z.iso.datetime({ offset: true });

export const myReport = z.object({
  id: z.uuid(),
  kind: reportKind,
  status: reportStatus,
  name: z.string().nullable(),
  description: z.string().nullable(),
  verification_question: z.string().nullable(),
  seen_at: timestamp,
  public_after: timestamp,
  /** Oculto por moderación. */
  hidden_at: timestamp.nullable(),
  client_ref: z.uuid().nullable(),
  report_attributes: reportDetail
    .pick({ size: true, sex: true, colors: true, has_collar: true, breed_guess: true })
    .nullable(),
  report_photos: z.array(
    z.object({
      position: z.number(),
      public_path: z.string().nullable(),
      process_status: processStatus,
      bbox: z.array(z.number()).nullable(),
    }),
  ),
});
export type MyReport = z.infer<typeof myReport>;

const QUARTER_MS = 15 * 60_000;

/** Desde cuándo lo ven los demás: al cerrar la tanda de 15 min de `public_after` (private.is_public). */
export const visibleAt = (publicAfter: string) =>
  Math.floor(Date.parse(publicAfter) / QUARTER_MS) * QUARTER_MS + QUARTER_MS;

/** Qué le está pasando al aviso, de lo que más importa a lo que menos. Una sola frase por aviso. */
export type Situation =
  | "hidden"
  | "reunited"
  | "closed"
  /** Todavía no lo ve nadie: menos de 15 min; "Delayed", avistamiento y comunitario, menos de 45. */
  | "waiting"
  | "waitingDelayed"
  | "processing"
  | "rejected"
  | "noDog"
  | "published";

export function situation(report: MyReport, now: number): Situation {
  if (report.hidden_at) return "hidden";
  if (report.status !== "active") return report.status;
  // Las fotos se procesan recién cuando el aviso es público.
  if (now < visibleAt(report.public_after)) {
    return report.kind === "sighted" || report.kind === "community" ? "waitingDelayed" : "waiting";
  }
  const photos = report.report_photos;
  // "failed" se reintenta solo.
  if (photos.some((p) => p.process_status === "pending" || p.process_status === "failed")) return "processing";
  if (photos.some((p) => p.process_status === "rejected")) return "rejected";
  // Con un perro en alguna foto no hace falta avisar.
  if (photos.length && photos.every((p) => p.bbox === null)) return "noDog";
  return "published";
}

/** Las fotos ya procesadas, en orden: la primera es la portada. */
export const publicPaths = (report: MyReport) =>
  [...report.report_photos]
    .sort((a, b) => a.position - b.position)
    .flatMap((photo) => (photo.public_path ? [photo.public_path] : []));

const rank = (report: MyReport) => (report.status === "active" && !report.hidden_at ? 0 : 1);

/** Activos primero; dentro de cada grupo se respeta el orden en que llegan. */
export const sortMine = (reports: MyReport[]) => [...reports].sort((a, b) => rank(a) - rank(b));

/** Solo perdido y en refugio tienen a quién volver. "Reunido" es final. */
export const canReunite = (report: MyReport) =>
  (report.kind === "lost" || report.kind === "sheltered") && report.status !== "reunited" && !report.hidden_at;

export type ReportEdit = {
  name: string;
  description: string;
  question: string;
  size: DogSize | null;
  sex: Exclude<DogSex, "unknown"> | null;
  colors: DogColor[];
  hasCollar: boolean | null;
};

export function editOf(report: MyReport): ReportEdit {
  const traits = report.report_attributes;
  return {
    name: report.name ?? "",
    description: report.description ?? "",
    question: report.verification_question ?? "",
    size: traits?.size ?? null,
    sex: traits?.sex === "male" || traits?.sex === "female" ? traits.sex : null,
    colors: traits?.colors ?? [],
    hasCollar: traits?.has_collar ?? null,
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Las columnas que cambian, por tabla: reescribir lo demás pisaría lo editado desde otro teléfono.
 * `before` null: va todo (tras un intento fallido no se sabe qué quedó guardado).
 */
export function editChanges(before: ReportEdit | null, after: ReportEdit) {
  const changed = (key: keyof ReportEdit) =>
    !before ||
    (key === "colors" ? !same([...before.colors].sort(), [...after.colors].sort()) : before[key] !== after[key]);
  const text = (value: string) => value.trim() || null;

  const report = {
    ...(changed("name") ? { name: text(after.name) } : {}),
    ...(changed("description") ? { description: text(after.description) } : {}),
    ...(changed("question") ? { verification_question: text(after.question) } : {}),
  };
  const attributes = {
    ...(changed("size") ? { size: after.size } : {}),
    ...(changed("sex") ? { sex: after.sex ?? ("unknown" as const) } : {}),
    ...(changed("colors") ? { colors: after.colors } : {}),
    ...(changed("hasCollar") ? { has_collar: after.hasCollar } : {}),
  };
  return {
    report: Object.keys(report).length ? report : null,
    attributes: Object.keys(attributes).length ? attributes : null,
  };
}

export type MineProblem =
  | "quota"
  | "invalid"
  | "reunited"
  | "suspended"
  | "denied"
  | "unchanged"
  | "offline"
  | "failed";

/** Por qué no se pudo cambiar o borrar (códigos en supabase/README.md). */
export function mineProblem(error: unknown): MineProblem {
  const { code, status, message } = (error ?? {}) as { code?: string; status?: number; message?: string };
  if (code === "KR001") return "quota";
  // 23514: el mismo dato inválido, escrito directo en la tabla y no por publish_report.
  if (code === "KR004" || code === "23514") return "invalid";
  if (code === "KR005") return "reunited";
  if (code === "KR008" || code === "user_banned") return "suspended";
  if (code === "42501") return "denied";
  // Lo pone la app: la base no cambió ninguna fila, o la que se borró sigue ahí.
  if (code === "sin_cambios") return "unchanged";
  if (status === 0 || message === "timeout") return "offline";
  return "failed";
}
