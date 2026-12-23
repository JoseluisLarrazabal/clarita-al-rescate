import { status } from "@clarita/shared/tokens";
import { CircleAlert, CircleCheck, Eye, House, Users } from "lucide-react-native";
import { Text, View } from "react-native";

const icons = { "circle-alert": CircleAlert, "circle-check": CircleCheck, eye: Eye, house: House, users: Users };

export function StatusBadge({ name }: { name: keyof typeof status }) {
  const { fill, text, ring, icon, label } = status[name];
  const Icon = icons[icon];

  return (
    // Sin "accessible": dentro de la tarjeta sería una parada de foco aparte; suelta, se lee su texto.
    <View
      className="min-h-badge flex-row items-center gap-1 self-start rounded-badge border-2 px-2"
      style={{ backgroundColor: fill, borderColor: ring }}
    >
      <Icon color={text} size={16} strokeWidth={2} />
      <Text className="font-text-bold text-meta" style={{ color: text }}>
        {label}
      </Text>
    </View>
  );
}
