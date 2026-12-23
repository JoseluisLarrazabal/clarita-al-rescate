import { motion, space } from "@clarita/shared/tokens";
import { useEffect, useEffectEvent } from "react";
import { AccessibilityInfo, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * Aviso corto al pie. Cada aviso es un objeto nuevo: así el mismo texto repetido vuelve a
 * anunciarse y reinicia el tiempo. Quien lo usa lo pone en null en onHide.
 */
export function Toast({ message, onHide }: { message: { text: string } | null; onHide: () => void }) {
  const insets = useSafeAreaInsets();
  const hide = useEffectEvent(onHide);
  useEffect(() => {
    if (!message) return;
    AccessibilityInfo.announceForAccessibility(message.text);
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
      <Text className="text-center font-text-semibold text-body text-on-primary">{message.text}</Text>
    </View>
  );
}
