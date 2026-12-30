import { color } from "@clarita/shared/tokens";
import { ShieldAlert } from "lucide-react-native";
import { Text, View } from "react-native";

import { textos } from "../lib/textos";

/** Se ve al pedir, responder y aceptar un contacto (invariante P6). */
export function AntiScam() {
  return (
    // Una sola parada del lector de pantalla.
    <View accessible className="flex-row items-start gap-3 rounded-photo border-2 border-status-sighted-ring bg-surface p-4">
      <ShieldAlert color={color.ink} size={24} strokeWidth={2} />
      <View className="flex-1 gap-2">
        {[textos.antiEstafa, textos.antiEstafaFoto, textos.antiEstafaLugar].map((line) => (
          <Text key={line} className="font-text-semibold text-body text-ink">
            {line}
          </Text>
        ))}
      </View>
    </View>
  );
}
