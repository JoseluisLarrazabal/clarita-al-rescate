import { useIsFocused } from "expo-router";
import { useEffect } from "react";
import { AccessibilityInfo } from "react-native";

// Anuncio explícito: una live region recién montada no se lee, y en iOS no existe.
// Solo la pantalla enfocada habla: las pestañas y la lista bajo el detalle siguen montadas.
export function useAnnounce(message: string | null | undefined) {
  const focused = useIsFocused();
  useEffect(() => {
    if (message && focused) AccessibilityInfo.announceForAccessibility(message);
  }, [message, focused]);
}
