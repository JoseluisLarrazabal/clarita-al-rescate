import { color, elevation } from "@clarita/shared/tokens";
import { CircleCheck, CloudUpload, TriangleAlert } from "lucide-react-native";
import { useState } from "react";
import { Text, View } from "react-native";

import { discard, dismissNotice, send, useOutbox } from "../lib/outbox";
import { useOnline } from "../lib/query";
import { textos } from "../lib/textos";
import { Button } from "./Button";
import { ConfirmSheet } from "./ConfirmSheet";
import { useAnnounce } from "./useAnnounce";

const notices = {
  sent: textos.publicado,
  deleted: textos.borradoPublicado,
  lost: textos.perdido,
};

/** El aviso sin enviar, o lo que le pasó al último. Sin nada que contar, no pinta nada. */
export function OutboxCard({ onFix, closable = true }: { onFix: () => void; closable?: boolean }) {
  const { item, sending, notice } = useOutbox();
  const online = useOnline();
  const [asking, setAsking] = useState(false);
  const [unsure, setUnsure] = useState(false);

  const message = !item
    ? notice && notices[notice]
    : sending
      ? textos.enviando
      : unsure
        ? textos.noSeConfirmo
        : item.problem === "fix"
          ? textos.enColaCorregir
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
    ? item.problem === "fix"
      ? TriangleAlert
      : CloudUpload
    : notice === "lost"
      ? TriangleAlert
      : CircleCheck;

  return (
    <View className="gap-3 rounded-card bg-surface p-4" style={{ boxShadow: elevation.card }}>
      <View className="flex-row items-start gap-3">
        <Icon color={color.primary} size={24} strokeWidth={2} />
        <Text className="flex-1 font-text-semibold text-body text-ink">{message}</Text>
      </View>
      {!item ? (
        closable && <Button variant="secondary" label="Entendido" onPress={dismissNotice} />
      ) : sending ? null : (
        // Mientras se envía no hay botones: descartar ahí podría dejar publicado un aviso descartado.
        <View className="gap-2">
          {item.problem === "fix" ? (
            <Button variant="secondary" label="Corregir" onPress={onFix} />
          ) : (
            <Button
              variant="secondary"
              label="Enviar ahora"
              onPress={() => {
                setUnsure(false);
                void send(true);
              }}
            />
          )}
          <Button variant="tertiary" label="Descartar" onPress={() => setAsking(true)} />
        </View>
      )}
      <ConfirmSheet
        visible={asking}
        title={textos.descartarTitulo}
        message={textos.descartarDetalle}
        confirmLabel="Descartar"
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          setUnsure(false);
          void discard().then((result) => setUnsure(result === "unsure"));
        }}
      />
    </View>
  );
}
