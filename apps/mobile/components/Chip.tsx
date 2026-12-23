import { color } from "@clarita/shared/tokens";
import { Check } from "lucide-react-native";
import { Pressable, Text } from "react-native";

type Props = {
  label: string;
  selected: boolean;
  onPress: () => void;
  /** "radio" para elegir una sola opción del grupo; "checkbox" para varias. */
  role: "radio" | "checkbox";
  disabled?: boolean;
};

export function Chip({ label, selected, onPress, role, disabled = false }: Props) {
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`min-h-touch flex-row items-center justify-center gap-2 rounded-pill border-2 px-4 py-2 active:scale-pressed ${
        selected ? "border-primary bg-selected" : "border-line bg-surface active:bg-selected"
      } ${disabled ? "opacity-50" : ""}`}
    >
      {selected ? <Check color={color.primary} size={16} strokeWidth={2} /> : null}
      <Text className={`shrink text-body text-ink ${selected ? "font-text-bold" : "font-text-semibold"}`}>{label}</Text>
    </Pressable>
  );
}
