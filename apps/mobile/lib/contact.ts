// "¿Es él?" y solicitudes de contacto, con el cliente con sesión.
// El número de WhatsApp no se guarda (ni caché, ni disco, ni rutas, ni registro): se pide al tocar y va a wa.me.
import {
  contactRequest,
  matchCandidate,
  parseRows,
  whatsappNumber,
  whatsappUrl,
  type ContactRequest,
  type MatchCandidate,
  type requestDraft,
} from "@clarita/shared";
import { useQuery } from "@tanstack/react-query";
import { Linking } from "react-native";

import { useIsAccount } from "./account";
import { run } from "./mine";
import { queryClient } from "./query";
import { supabase } from "./supabase";

// Lo que la base confirmó se escribe en la caché y se ve ya; la relectura va detrás, sin hacer esperar a
// nadie (sin red queda en pausa y con mala señal tarda medio minuto).
const reread = (key: "contacts" | "matches") => void queryClient.invalidateQueries({ queryKey: [key] });

// --- Coincidencias ---

export async function fetchMatches(reportId: string) {
  const data = await run((signal) => supabase!.rpc("report_matches", { report_id: reportId }).abortSignal(signal));
  return parseRows(matchCandidate, data).rows;
}

const matchesKey = (userId: string, reportId: string) => ["matches", userId, reportId];

export function useMatches(userId: string, reportId: string, enabled: boolean) {
  const signedIn = useIsAccount(userId);
  return useQuery({
    queryKey: matchesKey(userId, reportId),
    enabled: enabled && signedIn && !!supabase,
    queryFn: () => fetchMatches(reportId),
  });
}

type Lost = { userId: string; reportId: string };

/** Sin `isSame` deshace. false: no cambió nada (el candidato ya no está). */
export async function decideMatch({ userId, reportId }: Lost, match: MatchCandidate, isSame?: boolean) {
  const args = { match_id: match.match_id, ...(isSame === undefined ? {} : { is_same: isSame }) };
  try {
    const done = (await run((signal) => supabase!.rpc("decide_match", args).abortSignal(signal))) === true;
    if (done) {
      queryClient.setQueryData<MatchCandidate[]>(matchesKey(userId, reportId), (list) => {
        if (!list) return list;
        const others = list.filter((other) => other.match_id !== match.match_id);
        // El "No es" deshecho vuelve al final; la relectura lo pone en su lugar.
        if (isSame === undefined) return [...others, { ...match, match_status: "suggested" }];
        if (!isSame) return others;
        return list.map((other) => (other.match_id === match.match_id ? { ...other, match_status: "confirmed" } : other));
      });
    }
    return done;
  } finally {
    // También al fallar: lo que se ve tiene que ser lo que quedó.
    reread("matches");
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
export function useContacts(userId: string | undefined) {
  const signedIn = useIsAccount(userId);
  return useQuery({
    queryKey: ["contacts", userId],
    enabled: signedIn && !!supabase,
    queryFn: () => fetchContacts(userId!),
  });
}

type Contacts = Awaited<ReturnType<typeof fetchContacts>>;
// En la caché solo están las de la cuenta abierta: al cambiar de usuario se borran.
const patchContacts = (change: (contacts: Contacts) => Contacts) =>
  queryClient.setQueriesData<Contacts>({ queryKey: ["contacts"] }, (contacts) => contacts && change(contacts));

/** No hay notificaciones: al volver a una pantalla se vuelve a preguntar lo que esté viejo. */
export function refetchStaleContacts() {
  void queryClient.refetchQueries({ queryKey: ["contacts"], stale: true });
  void queryClient.refetchQueries({ queryKey: ["matches"], stale: true });
}

/** Deslizar para actualizar lo pide todo, aunque sea reciente. También los avisos de lo que pidió. */
export function pullContacts() {
  for (const queryKey of [["contacts"], ["matches"], ["reports", "one"]]) {
    void queryClient.refetchQueries({ queryKey, type: "active" });
  }
}

export async function sendRequest(reportId: string, draft: ReturnType<typeof requestDraft>["draft"]) {
  try {
    const data = await run((signal) =>
      supabase!
        .from("contact_requests")
        .insert({ report_id: reportId, ...draft })
        .select(COLUMNS)
        .abortSignal(signal)
        .single(),
    );
    // Quedó enviada aunque la fila no se entienda: en ese caso la trae la relectura.
    const sent = contactRequest.safeParse(data);
    if (sent.success) patchContacts((contacts) => ({ ...contacts, sent: [sent.data, ...contacts.sent] }));
  } finally {
    // Con la respuesta perdida pudo quedar enviada: se vuelve a leer.
    reread("contacts");
  }
}

/** false: no cambió nada (ya respondida, aviso oculto o falta el WhatsApp). */
export async function respondRequest(requestId: string, accept: boolean) {
  try {
    const done =
      (await run((signal) =>
        supabase!.rpc("respond_contact_request", { request_id: requestId, accept }).abortSignal(signal),
      )) === true;
    if (done) {
      const status: ContactRequest["status"] = accept ? "accepted" : "declined";
      patchContacts((contacts) => ({
        ...contacts,
        received: contacts.received.map((request) => (request.id === requestId ? { ...request, status } : request)),
      }));
    }
    return done;
  } finally {
    reread("contacts");
  }
}

/** false: la base ya no entrega el número (aviso cerrado u oculto, o cuenta suspendida). */
export async function openWhatsapp(requestId: string) {
  const number = whatsappNumber.parse(
    await run((signal) => supabase!.rpc("contact_whatsapp", { request_id: requestId }).abortSignal(signal)),
  );
  if (number === null) return false;
  // El error del sistema trae la dirección, con el número: no sale de aquí.
  await Linking.openURL(whatsappUrl(number)).catch(() => {
    throw new Error("no se pudo abrir WhatsApp");
  });
  return true;
}
