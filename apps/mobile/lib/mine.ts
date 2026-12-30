// Avisos propios: tablas por RLS con el cliente con sesión, nunca con `reader`.
import {
  myReport,
  parseRows,
  sortMine,
  type editChanges,
  type MyReport,
  type ReportStatus,
} from "@clarita/shared";
import { useQuery } from "@tanstack/react-query";

import { dropPending } from "./outbox";
import { queryClient, refreshReports, RequestError } from "./query";
import { supabase, withTimeout } from "./supabase";

// Las columnas van una por una: `*` sobre report_photos da 42501. El lugar exacto no se pide.
const COLUMNS = `id, kind, status, name, description, verification_question, seen_at, public_after, hidden_at, client_ref,
  report_attributes(size, sex, colors, has_collar, breed_guess),
  report_photos(position, public_path, process_status, bbox)`;

type Response = { data: unknown; error: { message: string; code: string } | null; status: number };

export async function run(request: (signal: AbortSignal) => PromiseLike<Response>): Promise<unknown> {
  const { data, error, status } = await withTimeout(request);
  if (error) throw Object.assign(new RequestError(error.message, status), { code: error.code });
  return data;
}

/** Una escritura que no tocó ninguna fila (oculto, o borrado desde otro teléfono) no puede pasar por hecha. */
async function write(request: (signal: AbortSignal) => PromiseLike<Response>) {
  const rows = await run(request);
  if (!Array.isArray(rows) || rows.length === 0) throw { code: "sin_cambios" };
}

export async function fetchMine(userId: string): Promise<MyReport[]> {
  const data = await run((signal) =>
    supabase!
      .from("reports")
      .select(COLUMNS)
      // RLS ya limita a lo propio; así tampoco se guarda lo de otra sesión bajo la clave de esta.
      .eq("author_id", userId)
      .order("created_at", { ascending: false })
      // shortcut: sin paginar; hace falta si alguien se acerca a 100 avisos.
      .limit(100)
      .abortSignal(signal),
  );
  return sortMine(parseRows(myReport, data).rows);
}

const key = (userId: string | undefined) => ["mine", userId];

/** Sin usuario no se pide nada: mirar no crea sesión. */
export const useMyReports = (userId: string | undefined) =>
  useQuery({ queryKey: key(userId), enabled: !!userId && !!supabase, queryFn: () => fetchMine(userId!) });

export const refetchStaleMine = () => void queryClient.refetchQueries({ queryKey: ["mine"], stale: true });

export async function saveEdit(report: MyReport, { report: columns, attributes }: ReturnType<typeof editChanges>) {
  try {
    if (columns) {
      await write((signal) =>
        supabase!.from("reports").update(columns).eq("id", report.id).select("id").abortSignal(signal),
      );
    }
    if (!attributes) return;
    // Sin fila de atributos (no se publicó por la app) se crea; upsert pediría permiso sobre report_id.
    if (report.report_attributes) {
      await write((signal) =>
        supabase!
          .from("report_attributes")
          .update(attributes)
          .eq("report_id", report.id)
          .select("report_id")
          .abortSignal(signal),
      );
    } else {
      await run((signal) =>
        supabase!.from("report_attributes").insert({ report_id: report.id, ...attributes }).abortSignal(signal),
      );
    }
  } finally {
    // También al fallar: lo que se ve tiene que ser lo que quedó.
    await refreshReports();
  }
}

/** Cerrar, reabrir o reunir. Repetirlo tras una respuesta perdida no gasta cupo ni falla. */
export async function setStatus(id: string, status: ReportStatus) {
  try {
    await write((signal) => supabase!.from("reports").update({ status }).eq("id", id).select("id").abortSignal(signal));
  } finally {
    await refreshReports();
  }
}

export async function deleteReport(userId: string, report: MyReport) {
  // Primero la cola: con un envío pendiente, el reintento lo volvería a publicar.
  if (report.client_ref) await dropPending(report.client_ref);
  try {
    await run((signal) => supabase!.from("reports").delete().eq("id", report.id).abortSignal(signal));
    // Las filas borradas no dicen nada (con solicitudes de contacto puede dar 0): se vuelve a leer.
    const left = await run((signal) => supabase!.from("reports").select("id").eq("id", report.id).abortSignal(signal));
    if (!Array.isArray(left) || left.length > 0) throw { code: "sin_cambios" };
    queryClient.setQueryData<MyReport[]>(key(userId), (list) => list?.filter((other) => other.id !== report.id));
  } finally {
    // Sin esperar: quien borra sale de la pantalla.
    void refreshReports();
  }
}
