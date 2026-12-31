import { AccessibilityInfo } from "react-native";

// TalkBack descarta el foco que se pide en el mismo instante en que cambia la pantalla: hay que esperar.
export function focusReader(target: Parameters<typeof AccessibilityInfo.sendAccessibilityEvent>[0]) {
  const timer = setTimeout(() => AccessibilityInfo.sendAccessibilityEvent(target, "focus"), 500);
  return () => clearTimeout(timer);
}
