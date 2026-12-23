import { useEffect } from "react";
import { AccessibilityInfo } from "react-native";

// Anuncio explícito: una live region recién montada no se lee, y en iOS no existe.
export function useAnnounce(message: string | null | undefined) {
  useEffect(() => {
    if (message) AccessibilityInfo.announceForAccessibility(message);
  }, [message]);
}
