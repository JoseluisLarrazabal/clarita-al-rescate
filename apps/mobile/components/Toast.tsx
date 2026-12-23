import { motion, space } from "@clarita/shared/tokens";
import { useEffect, useEffectEvent } from "react";
import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAnnounce } from "./useAnnounce";

/** Aviso corto al pie. Quien lo usa guarda el mensaje y lo pone en null en onHide. */
export function Toast({ message, onHide }: { message: string | null; onHide: () => void }) {
  const insets = useSafeAreaInsets();
  const hide = useEffectEvent(onHide);
  useAnnounce(message);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => hide(), motion.duration.toast);
    return () => clearTimeout(timer);
  }, [message]);

  if (!message) return null;

  return (
    <View
      pointerEvents="none"
      className="absolute inset-x-screen rounded-card bg-ink px-4 py-3"
      style={{ bottom: insets.bottom + space[6] }}
    >
      <Text className="text-center font-text-semibold text-body text-on-primary">{message}</Text>
    </View>
  );
}
