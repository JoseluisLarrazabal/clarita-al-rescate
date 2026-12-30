// "¿Es él?" y solicitudes de contacto, con el cliente con sesión.
// El número de WhatsApp no se guarda (ni caché, ni disco, ni rutas, ni registro): se pide al tocar y va a wa.me.
import {
  contactRequest,
  matchCandidate,
  nextStep,
  parseRows,
  whatsappNumber,
  whatsappUrl,
  type requestDraft,
} from "@clarita/shared";
import { useQuery } from "@tanstack/react-query";
import { Linking } from "react-native";

import { run } from "./mine";
import { queryClient } from "./query";
import { supabase } from "./supabase";

// --- Coincidencias ---

export async function fetchMatches(reportId: string) {
  const data = await run((signal) => supabase!.rpc("report_matches", { report_id: reportId }).abortSignal(signal));
  return parseRows(matchCandidate, data).rows;
}

export const useMatches = (userId: string, reportId: string, enabled: boolean) =>
  useQuery({
    queryKey: ["matches", userId, reportId],
    enabled: enabled && !!supabase,
    queryFn: () => fetchMatches(reportId),
  });

/** Sin `isSame` deshace. false: no cambió nada (el candidato ya no está). */
export async function decideMatch(matchId: string, isSame?: boolean) {
  const args = { match_id: matchId, ...(isSame === undefined ? {} : { is_same: isSame }) };
  try {
    return (await run((signal) => supabase!.rpc("decide_match", args).abortSignal(signal))) === true;
  } finally {
    // También al fallar: lo que se ve tiene que ser lo que quedó.
    await queryClient.invalidateQueries({ queryKey: ["matches"] });
  }
}

// --- Solicitudes ---

// Una por una: la lectura es por columna y `*` da 42501.
const COLUMNS = "id, report_id, message, answer, status, created_at";

/** `sent`: las que pidió esta persona. `received`: las de sus avisos. */
export async function fetchContacts(userId: string) {
  const [sent, received] = await Promise.all([
    run((signal) =>
      supabase!
        .from("contact_requests")
        .select(COLUMNS)
        .eq("requester_id", userId)
        .order("created_at", { ascending: false })
        // shortcut: sin paginar; hace falta si alguien se acerca a 100 solicitudes.
        .limit(100)
        .abortSignal(signal),
    ),
    run((signal) =>
      supabase!
        .from("contact_requests")
        .select(`${COLUMNS}, reports!inner(author_id)`)
        .eq("reports.author_id", userId)
        .order("created_at", { ascending: false })
        .limit(100)
        .abortSignal(signal),
    ),
  ]);
  return { sent: parseRows(contactRequest, sent).rows, received: parseRows(contactRequest, received).rows };
}

/** Solo con cuenta: a una sesión anónima la base no le muestra ninguna. */
export const useContacts = (userId: string | undefined) =>
  useQuery({ queryKey: ["contacts", userId], enabled: !!userId && !!supabase, queryFn: () => fetchContacts(userId!) });

const refreshContacts = () => queryClient.invalidateQueries({ queryKey: ["contacts"] });

/** No hay notificaciones: al volver a una pantalla se vuelve a preguntar lo que esté viejo. */
export function refetchStaleContacts() {
  void queryClient.refetchQueries({ queryKey: ["contacts"], stale: true });
  void queryClient.refetchQueries({ queryKey: ["matches"], stale: true });
}

export async function sendRequest(reportId: string, draft: ReturnType<typeof requestDraft>["draft"]) {
  const insert = () =>
    run((signal) => supabase!.from("contact_requests").insert({ report_id: reportId, ...draft }).abortSignal(signal));
  try {
    await insert().catch(async (error) => {
      // Un token viejo se arregla renovándolo; si es la política la que dice que no, lo repite.
      if (nextStep(error) !== "refresh") throw error;
      const renewed = await supabase!.auth.refreshSession();
      if (renewed.error) throw renewed.error;
      await insert();
    });
  } finally {
    // Con la respuesta perdida pudo quedar enviada: se vuelve a leer.
    await refreshContacts();
  }
}

/** false: no cambió nada (ya respondida, aviso oculto o falta el WhatsApp). */
export async function respondRequest(requestId: string, accept: boolean) {
  try {
    const data = await run((signal) =>
      supabase!.rpc("respond_contact_request", { request_id: requestId, accept }).abortSignal(signal),
    );
    return data === true;
  } finally {
    await refreshContacts();
  }
}

/** false: la base ya no entrega el número (aviso cerrado u oculto, o cuenta suspendida). */
export async function openWhatsapp(requestId: string) {
  const number = whatsappNumber.parse(
    await run((signal) => supabase!.rpc("contact_whatsapp", { request_id: requestId }).abortSignal(signal)),
  );
  if (number === null) return false;
  await Linking.openURL(whatsappUrl(number));
  return true;
}
