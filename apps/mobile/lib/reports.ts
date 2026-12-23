import {
  nextSkip,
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

// Cada respuesta se valida aquí, antes de que llegue a una pantalla.
async function unwrap<T>(
  schema: z.ZodType<T>,
  request: PromiseLike<{ data: unknown; error: { message: string } | null; status: number }>,
) {
  const { data, error, status } = await request;
  if (error) throw new RequestError(error.message, status);
  return schema.parse(data);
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
    queryFn: ({ pageParam, signal }) =>
      unwrap(
        z.array(reportSummary),
        client().rpc("search_reports", searchArgs(center!, filters, pageParam)).abortSignal(signal),
      ),
    getNextPageParam: (last, pages) => nextSkip(last.length, pages.length),
    select: (data) => uniqueById(data.pages.flat()),
  });
}

/** `null`: el aviso no existe, está cerrado u oculto. */
export function useReport(id: string) {
  return useQuery({
    queryKey: ["reports", "one", id],
    enabled: !!supabase,
    queryFn: async ({ signal }): Promise<ReportDetail | null> => {
      const rows = await unwrap(z.array(reportDetail), client().rpc("get_report", { id }).abortSignal(signal));
      return rows[0] ?? null;
    },
  });
}
