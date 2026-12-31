import { Text, View } from "react-native";

import { textos } from "../lib/textos";

/** Lo que escribió otra persona, enmarcado y entre comillas: que no parezca algo que dice la app. */
export function Quote({ label, text }: { label: string; text: string }) {
  return (
    <View accessible className="gap-1 rounded-photo border-l-4 border-line bg-bg p-3">
      <Text className="font-text-semibold text-meta text-ink-2">{label}</Text>
      <Text className="font-text text-body text-ink">{text ? `“${text}”` : textos.sinTexto}</Text>
    </View>
  );
}
