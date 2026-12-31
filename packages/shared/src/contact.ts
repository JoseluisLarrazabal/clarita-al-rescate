// "¿Es él?" y solicitudes de contacto: lo que devuelven report_matches, contact_requests y
// contact_whatsapp, y la lógica pura de esas pantallas. Todo lo que escribió otra persona es texto plano.
import { z } from "zod";

import { contactRequestStatus } from "./enums";
import type { Situation } from "./mine";
import { reportDetail } from "./reports";
import { cleanText, otherText } from "./text";

// --- Coincidencias ---

export const matchCandidate = reportDetail.extend({
  match_id: z.uuid(),
  /** La base no manda el puntaje: solo estas dos palabras. */
  similarity: z.enum(["high", "medium"]),
  // Los rechazados no salen de report_matches.
  match_status: z.enum(["suggested", "confirmed"]),
  distance_m: z.number(),
});
export type MatchCandidate = z.infer<typeof matchCandidate>;

export const similarityLabel: Record<MatchCandidate["similarity"], string> = {
  high: "Muy parecido",
  medium: "Parecido",
};

/** Solo un perdido propio activo y ya visible tiene con qué compararse. */
export const hasMatches = (kind: string, situation: Situation) =>
  kind === "lost" && ["processing", "rejected", "noDog", "published"].includes(situation);

// --- Solicitudes de contacto ---

export const MESSAGE_MAX = 1000;
export const ANSWER_MAX = 500;

export const contactRequest = z.object({
  id: z.uuid(),
  report_id: z.uuid(),
  message: z.string().transform(cleanText),
  answer: otherText,
  status: contactRequestStatus,
  created_at: z.iso.datetime({ offset: true }),
});
export type ContactRequest = z.infer<typeof contactRequest>;

/**
 * Las de un aviso, de la más vieja a la más nueva: su número no cambia y, al releer, las nuevas entran
 * abajo sin mover lo que está bajo el dedo.
 */
export const requestsFor = (reportId: string, list: ContactRequest[]) =>
  list
    .filter((request) => request.report_id === reportId)
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id));

/** Lo que se envía, ya limpio. `missing`: lo que falta para poder enviarlo. */
export function requestDraft(message: string, answer: string, hasQuestion: boolean) {
  const draft = { message: cleanText(message), answer: (hasQuestion && cleanText(answer)) || null };
  const missing = { message: !draft.message, answer: hasQuestion && !draft.answer };
  return { draft, missing: missing.message || missing.answer ? missing : null };
}

export type RequestProblem = "quota" | "suspended" | "exists" | "closed" | "offline" | "failed";

/** Por qué no se pudo enviar (códigos en supabase/README.md). */
export function requestProblem(error: unknown): RequestProblem {
  const { code, status, message } = (error ?? {}) as { code?: string; status?: number; message?: string };
  if (code === "KR006") return "quota";
  // KR008 lo dice la base; user_banned, Auth al renovar.
  if (code === "KR008" || code === "user_banned") return "suspended";
  // Ya había pedido: no se puede insistir.
  if (code === "23505") return "exists";
  // La política: el aviso ya no es público, es propio o falta la respuesta. 23503: ya no existe.
  if (code === "42501" || code === "23503") return "closed";
  if (status === 0 || message === "timeout") return "offline";
  return "failed";
}

/** E.164, lo mismo que exige la base. null: la base ya no lo entrega. */
export const whatsappNumber = z
  .string()
  .regex(/^\+[1-9]\d{6,14}$/)
  .nullable();

export const whatsappUrl = (number: string) => `https://wa.me/${number.slice(1)}`;
