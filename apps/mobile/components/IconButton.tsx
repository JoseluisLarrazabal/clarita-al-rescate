import { color } from "@clarita/shared/tokens";
import type { LucideIcon } from "lucide-react-native";
import { Pressable } from "react-native";

type Props = { icon: LucideIcon; label: string; onPress: () => void; disabled?: boolean };

export function IconButton({ icon: Icon, label, onPress, disabled = false }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`h-touch w-touch items-center justify-center rounded-pill border-2 border-line bg-surface active:scale-pressed active:bg-selected ${disabled ? "opacity-50" : ""}`}
    >
      <Icon color={color.ink} size={24} strokeWidth={2} />
    </Pressable>
  );
}
