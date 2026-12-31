import { color, elevation } from "@clarita/shared/tokens";
import { useRouter } from "expo-router";
import { CircleCheck, CloudUpload, TriangleAlert } from "lucide-react-native";
import { useState } from "react";
import { Text, View } from "react-native";

import { continueWithoutAccount, useAccount } from "../lib/account";
import { discard, dismissNotice, send, useOutbox } from "../lib/outbox";
import { useOnline } from "../lib/query";
import { textos } from "../lib/textos";
import { Button } from "./Button";
import { ConfirmSheet } from "./ConfirmSheet";
import { useAnnounce } from "./useAnnounce";

const notices = {
  sent: textos.publicado,
  sentLost: textos.publicadoPerdido,
  deleted: textos.borradoPublicado,
  unconfirmed: textos.borradoSinConfirmar,
  lost: textos.perdido,
};

export function GuestSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { item } = useOutbox();
  return (
    <ConfirmSheet
      visible={visible}
      title={textos.seguirSinCuentaTitulo}
      message={item?.kind === "lost" ? textos.seguirSinCuentaPerdidoDetalle : textos.seguirSinCuentaDetalle}
      confirmLabel={textos.seguirSinCuenta}
      onCancel={onClose}
      onConfirm={() => {
        onClose();
        void continueWithoutAccount().catch(() => {});
      }}
    />
  );
}

/** El aviso sin enviar, o lo que le pasó al último. Sin nada que contar, no pinta nada. */
export function OutboxCard({ onFix, closable = true }: { onFix?: () => void; closable?: boolean }) {
  const { item, sending, notice } = useOutbox();
  const online = useOnline();
  const router = useRouter();
  const account = useAccount();
  const [leaving, setLeaving] = useState(false);
  // Un perdido no sale sin cuenta, se haya cerrado sola o se haya seguido sin ella: no hay "sin cuenta".
  const lostWaits =
    !!item && !item.discarding && item.kind === "lost" && (account.status === "closed" || account.status === "guest");
  // La sesión de la cuenta se cerró: el avistamiento espera a que entre de nuevo, o a seguir sin ella.
  const closed = !!item && !item.discarding && !lostWaits && !sending && account.status === "closed";
  // El client_ref que se quiere descartar: el envío puede terminar con la hoja abierta.
  const [asking, setAsking] = useState<string | null>(null);
  // Se recuerda para que el texto de la hoja no cambie si el registro desaparece mientras tanto.
  const [tried, setTried] = useState(false);

  const message = !item
    ? notice && notices[notice]
    : item.discarding
      ? sending
        ? textos.descartando
        : online
          ? textos.borradoPendiente
          : textos.borradoSinSenal
      : lostWaits
        ? account.status === "closed"
          ? textos.sesionCerrada
          : textos.perdidoSinCuenta
      : sending
        ? textos.enviando
        : closed
          ? textos.sesionCerrada
          : item.problem === "fix"
            ? textos.enColaCorregir
            : item.problem === "suspended"
              ? textos.enColaSuspendida
              : item.problem === "quota"
                ? textos.enColaCupo
                : item.problem === "later"
                  ? online
                    ? textos.enColaFalla
                    : textos.enColaSinSenal
                  : textos.sinEnviar;
  useAnnounce(message);
  if (!message) return null;

  const Icon = item
    ? (item.problem === "fix" || item.problem === "suspended") && !item.discarding
      ? TriangleAlert
      : CloudUpload
    : notice === "lost" || notice === "unconfirmed"
      ? TriangleAlert
      : CircleCheck;

  return (
    <View className="gap-3 rounded-card bg-surface p-4" style={{ boxShadow: elevation.card }}>
      <View className="flex-row items-start gap-3">
        <Icon color={color.primary} size={24} strokeWidth={2} />
        <Text className="flex-1 font-text-semibold text-body text-ink">{message}</Text>
      </View>
      {!item && notice === "sentLost" ? (
        <Text className="font-text text-body text-ink">{textos.antiEstafa}</Text>
      ) : null}
      {!item ? (
        closable && <Button variant="secondary" label="Entendido" onPress={dismissNotice} />
      ) : sending && !lostWaits ? null : item.discarding ? (
        <Button variant="secondary" label={textos.reintentar} onPress={() => void send()} />
      ) : (
        <View className="gap-2">
          {closed || lostWaits ? (
            <>
              <Button
                variant="secondary"
                label={account.status === "closed" ? textos.entrarDeNuevo : textos.entrarConCorreo}
                onPress={() => router.navigate("/entrar")}
              />
              {closed ? (
                <Button variant="secondary" label={textos.seguirSinCuenta} onPress={() => setLeaving(true)} />
              ) : null}
            </>
          ) : item.problem === "fix" ? (
            <Button
              variant="secondary"
              label="Corregir"
              onPress={onFix ?? (() => router.navigate(item.kind === "lost" ? "/perdi" : "/vi"))}
            />
          ) : account.status === "suspended" ? null : (
            <Button variant="secondary" label="Enviar ahora" onPress={() => void send(true)} />
          )}
          <Button
            variant="tertiary"
            label="Descartar"
            onPress={() => {
              setTried(item.triedBy.length > 0);
              setAsking(item.clientRef);
            }}
          />
        </View>
      )}
      <GuestSheet visible={leaving} onClose={() => setLeaving(false)} />
      <ConfirmSheet
        visible={asking !== null}
        title={textos.descartarTitulo}
        message={tried ? textos.descartarIntentadoDetalle : textos.descartarDetalle}
        confirmLabel="Descartar"
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          setAsking(null);
          if (asking) void discard(asking);
        }}
      />
    </View>
  );
}
