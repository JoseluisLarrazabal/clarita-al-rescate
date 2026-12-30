// Solicitudes recibidas en un aviso propio. El mensaje es de un desconocido: texto plano, sin enlaces.
import { formatTimeAgo, mineProblem, type ContactRequest, type MyReport } from "@clarita/shared";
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
import { useAnnounce } from "./useAnnounce";

const rank = (request: ContactRequest) => (request.status === "pending" ? 0 : 1);

export function Requests({ report, userId }: { report: MyReport; userId: string }) {
  const contacts = useContacts(userId);
  const list = contacts.data?.received
    .filter((request) => request.report_id === report.id)
    .sort((a, b) => rank(a) - rank(b));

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

type Asking = { id: string; accept: boolean };
type ReceivedProps = { report: MyReport; userId: string; list: ContactRequest[] };

function Received({ report, userId, list }: ReceivedProps) {
  const router = useRouter();
  const profile = useProfile(userId);
  const [asking, setAsking] = useState<Asking | null>(null);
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
  const needsNumber = profile.data?.whatsapp === null;

  async function respond({ id, accept }: Asking) {
    if (lock.current) return;
    lock.current = true;
    setBusy({ id, accept });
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
      setProblem({ id, text: problemaAviso[mineProblem(error)] });
    }
    lock.current = false;
    setBusy(null);
  }

  return (
    <>
      <AntiScam />
      {pending && blocked ? <Text className="font-text-semibold text-body text-ink">{blocked}</Text> : null}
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
          <View accessible className="gap-1">
            <Text className="font-text-semibold text-meta text-ink-2">{textos.loQueEscribio}</Text>
            <Text className="font-text text-body text-ink">{request.message}</Text>
          </View>
          {request.answer ? (
            <View accessible className="gap-1">
              <Text className="font-text-semibold text-meta text-ink-2">{textos.suRespuesta}</Text>
              <Text className="font-text text-body text-ink">{request.answer}</Text>
            </View>
          ) : null}
          {request.status !== "pending" ? (
            <Text className="font-text-bold text-body text-ink">
              {request.status === "accepted" ? textos.aceptaste : textos.noAceptaste}
            </Text>
          ) : blocked ? null : (
            <View className="gap-2">
              {needsNumber ? null : (
                <Button
                  variant="secondary"
                  label={textos.aceptar}
                  accessibilityLabel={textos.aceptarSolicitud(index + 1)}
                  loading={busy?.id === request.id && busy.accept}
                  disabled={busy !== null}
                  onPress={() => setAsking({ id: request.id, accept: true })}
                />
              )}
              <Button
                variant="tertiary"
                label={textos.noAceptar}
                accessibilityLabel={textos.noAceptarSolicitud(index + 1)}
                loading={busy?.id === request.id && !busy.accept}
                disabled={busy !== null}
                onPress={() => setAsking({ id: request.id, accept: false })}
              />
            </View>
          )}
          {problem?.id === request.id ? (
            <Text className="font-text-semibold text-body text-ink">{problem.text}</Text>
          ) : null}
        </View>
      ))}
      {/* Las dos respuestas son finales: ambas se confirman. */}
      <ConfirmSheet
        visible={asking !== null}
        title={asking?.accept === false ? textos.noAceptarTitulo : textos.aceptarTitulo}
        message={asking?.accept === false ? textos.noAceptarDetalle : textos.aceptarDetalle}
        confirmLabel={asking?.accept === false ? textos.noAceptar : textos.aceptar}
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          setAsking(null);
          if (asking) void respond(asking);
        }}
      >
        {asking?.accept ? <AntiScam /> : null}
      </ConfirmSheet>
    </>
  );
}
