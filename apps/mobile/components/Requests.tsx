// Solicitudes recibidas en un aviso propio. El mensaje es de un desconocido: texto plano, sin enlaces.
import { formatTimeAgo, mineProblem, requestsFor, type ContactRequest, type MyReport } from "@clarita/shared";
import { elevation } from "@clarita/shared/tokens";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { AccessibilityInfo, Text, View } from "react-native";

import { useProfile } from "../lib/account";
import { respondRequest, useContacts } from "../lib/contact";
import { refreshReports } from "../lib/query";
import { problemaAviso, textos } from "../lib/textos";
import { AntiScam } from "./AntiScam";
import { Button } from "./Button";
import { ConfirmSheet } from "./ConfirmSheet";
import { ContactsError } from "./ContactsError";
import { Notice } from "./Notice";
import { Quote } from "./Quote";
import { useAnnounce } from "./useAnnounce";

export function Requests({ report, userId }: { report: MyReport; userId: string }) {
  const contacts = useContacts(userId);
  const list = contacts.data && requestsFor(report.id, contacts.data.received);

  return (
    <View className="gap-3">
      <Text accessibilityRole="header" className="font-display text-card text-ink">
        {textos.solicitudes}
      </Text>
      {!list ? (
        contacts.isError ? (
          <ContactsError query={contacts} />
        ) : (
          <Text className="font-text text-body text-ink-2">{textos.revisandoSolicitudes}</Text>
        )
      ) : list.length ? (
        <Received report={report} userId={userId} list={list} />
      ) : (
        <Text className="font-text text-body text-ink-2">{textos.sinSolicitudes}</Text>
      )}
    </View>
  );
}

/** La solicitud entera, como estaba al tocar: la hoja muestra lo de esa persona aunque la lista se relea. */
type Asking = { request: ContactRequest; number: number; accept: boolean };
type ReceivedProps = { report: MyReport; userId: string; list: ContactRequest[] };

function Received({ report, userId, list }: ReceivedProps) {
  const router = useRouter();
  const profile = useProfile(userId);
  const [asking, setAsking] = useState<Asking | null>(null);
  // La hoja sigue guardando el texto mientras se cierra.
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<Asking | null>(null);
  const [problem, setProblem] = useState<{ id: string; text: string } | null>(null);
  const lock = useRef(false);
  useAnnounce(problem?.text);

  const pending = list.some((request) => request.status === "pending");
  // La base no deja responder un oculto; con el aviso cerrado, aceptar no entregaría el número.
  const blocked = report.hidden_at
    ? textos.responderOculto
    : report.status !== "active"
      ? textos.responderInactivo
      : null;
  // Sin haber leído el número no se ofrece aceptar: antes hay que verlo.
  const whatsapp = profile.data?.whatsapp;
  const needsNumber = whatsapp === null;

  function ask(next: Asking) {
    setAsking(next);
    setConfirming(true);
    // Pudo cambiar desde otro teléfono.
    if (next.accept) void profile.refetch();
  }

  async function respond(answer: Asking) {
    if (lock.current) return;
    const { accept } = answer;
    const id = answer.request.id;
    lock.current = true;
    setBusy(answer);
    setProblem(null);
    try {
      if (await respondRequest(id, accept)) {
        AccessibilityInfo.announceForAccessibility(accept ? textos.aceptaste : textos.noAceptaste);
      } else {
        setProblem({ id, text: textos.noRespondida });
        // Pudo borrarse el número desde otro teléfono u ocultarse el aviso.
        void profile.refetch();
        void refreshReports();
      }
    } catch (error) {
      const why = mineProblem(error);
      const unknown = accept ? textos.noSeSabeAceptada : textos.noSeSabeNoAceptada;
      setProblem({ id, text: why === "offline" || why === "failed" ? unknown : problemaAviso[why] });
    }
    lock.current = false;
    setBusy(null);
  }

  return (
    <>
      <AntiScam />
      {pending && blocked ? <Text className="font-text-semibold text-body text-ink">{blocked}</Text> : null}
      {pending && !blocked && !profile.data && (profile.isError || profile.fetchStatus === "paused") ? (
        <Notice message={textos.fallaPerfil} onRetry={() => void profile.refetch()} retrying={profile.isFetching} />
      ) : null}
      {pending && !blocked && needsNumber ? (
        <View className="gap-3">
          <Text className="font-text-semibold text-body text-ink">{textos.faltaWhatsapp}</Text>
          {/* Al guardar, "Tu perfil" vuelve aquí. */}
          <Button variant="secondary" label={textos.agregarWhatsapp} onPress={() => router.navigate("/perfil")} />
        </View>
      ) : null}
      {list.map((request, index) => (
        <View key={request.id} className="gap-3 rounded-card bg-surface p-4" style={{ boxShadow: elevation.card }}>
          <Text accessibilityRole="header" className="font-text-bold text-body text-ink">
            {textos.solicitudNumero(index + 1, formatTimeAgo(request.created_at))}
          </Text>
          <Written request={request} />
          {request.status !== "pending" ? (
            <Text className="font-text-bold text-body text-ink">
              {request.status === "accepted" ? textos.aceptaste : textos.noAceptaste}
            </Text>
          ) : blocked ? null : (
            <View className="gap-2">
              {!whatsapp ? null : (
                <Button
                  variant="secondary"
                  label={textos.aceptar}
                  accessibilityLabel={textos.aceptarSolicitud(index + 1)}
                  loading={busy?.request.id === request.id && busy.accept}
                  disabled={busy !== null}
                  onPress={() => ask({ request, number: index + 1, accept: true })}
                />
              )}
              <Button
                variant="tertiary"
                label={textos.noAceptar}
                accessibilityLabel={textos.noAceptarSolicitud(index + 1)}
                loading={busy?.request.id === request.id && !busy.accept}
                disabled={busy !== null}
                onPress={() => ask({ request, number: index + 1, accept: false })}
              />
            </View>
          )}
          {/* Respondida (aquí, en otro teléfono o con la respuesta perdida), el estado ya lo dice. */}
          {problem?.id === request.id && request.status === "pending" ? (
            <Text className="font-text-semibold text-body text-ink">{problem.text}</Text>
          ) : null}
        </View>
      ))}
      {/* Las dos respuestas son finales: ambas se confirman. */}
      <ConfirmSheet
        visible={confirming && !(asking?.accept && !whatsapp)}
        title={
          asking?.accept === false
            ? textos.noAceptarTitulo(asking.number)
            : textos.aceptarTitulo(asking?.number ?? 1)
        }
        message={asking?.accept === false ? textos.noAceptarDetalle : textos.aceptarDetalle(whatsapp ?? "")}
        confirmLabel={asking?.accept === false ? textos.noAceptar : textos.aceptar}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          if (asking) void respond(asking);
        }}
      >
        {asking ? <Written request={asking.request} /> : null}
        {asking?.accept ? <AntiScam /> : null}
      </ConfirmSheet>
    </>
  );
}

/** El mensaje y la respuesta de quien pidió. */
function Written({ request }: { request: ContactRequest }) {
  return (
    <>
      <Quote label={textos.loQueEscribio} text={request.message} />
      {request.answer ? <Quote label={textos.suRespuesta} text={request.answer} /> : null}
    </>
  );
}
