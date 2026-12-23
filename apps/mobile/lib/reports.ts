import {
  nextSkip,
  parseRows,
  reportDetail,
  reportSummary,
  searchArgs,
  uniqueById,
  type Filters,
  type ReportDetail,
} from "@clarita/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { z } from "zod";

import { RequestError } from "./query";
import { supabase } from "./supabase";

const TIMEOUT_MS = 15_000;

// El `db.timeout` de postgrest-js se apaga al llegar los encabezados: un cuerpo colgado dejaba la
// pantalla cargando siempre. Este tope dura hasta que la respuesta se leyó entera.
async function send(
  signal: AbortSignal,
  request: (signal: AbortSignal) => PromiseLike<{ data: unknown; error: { message: string } | null; status: number }>,
): Promise<unknown> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, TIMEOUT_MS);
  signal.addEventListener("abort", abort);
  try {
    const { data, error, status } = await request(controller.signal);
    if (error) throw new RequestError(error.message, status);
    return data;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}

function client() {
  // Las pantallas lo comprueban antes; esto es para que un olvido falle con nombre.
  if (!supabase) throw new RequestError("Faltan las variables EXPO_PUBLIC_SUPABASE_*", 400);
  return supabase;
}

export function useNearbyReports(center: { lat: number; lng: number } | null, filters: Filters) {
  return useInfiniteQuery({
    queryKey: ["reports", "near", center && searchArgs(center, filters, 0)],
    enabled: !!center && !!supabase,
    initialPageParam: 0,
    // Cada respuesta se valida aquí, antes de que llegue a una pantalla.
    queryFn: async ({ pageParam, signal }) =>
      parseRows(
        reportSummary,
        await send(signal, (timed) =>
          client().rpc("search_reports", searchArgs(center!, filters, pageParam)).abortSignal(timed),
        ),
      ),
    getNextPageParam: (last, pages) => nextSkip(last.received, pages.length),
    select: (data) => uniqueById(data.pages.flatMap((page) => page.rows)),
  });
}

/** `null`: el aviso no existe, está cerrado u oculto. */
export function useReport(id: string) {
  return useQuery({
    queryKey: ["reports", "one", id],
    enabled: !!supabase,
    queryFn: async ({ signal }): Promise<ReportDetail | null> => {
      const data = await send(signal, (timed) => client().rpc("get_report", { id }).abortSignal(timed));
      return z.array(reportDetail).parse(data)[0] ?? null;
    },
  });
}
