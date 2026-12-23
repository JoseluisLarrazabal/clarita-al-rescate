import { color, space } from "@clarita/shared/tokens";
import type { LucideIcon } from "lucide-react-native";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Props = {
  /** Título de pantalla; se omite cuando la pantalla ya tiene barra de navegación. */
  title?: string;
  icon: LucideIcon;
  message: string;
  action?: { label: string; onPress: () => void };
};

// ScrollView: con la letra al 200 % el contenido puede no entrar en la pantalla.
export function EmptyState({ title, icon: Icon, message, action }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      className="flex-1 bg-bg"
      contentContainerClassName="grow px-screen pb-6"
      contentContainerStyle={{ paddingTop: title ? insets.top + space[4] : 0 }}
    >
      {title ? (
        <Text accessibilityRole="header" className="font-display text-title text-ink">
          {title}
        </Text>
      ) : null}
      <View className="grow items-center justify-center gap-4 py-6">
        <Icon color={color["ink-2"]} size={48} strokeWidth={2} />
        <Text className="text-center font-text text-body text-ink-2">{message}</Text>
      </View>
      {action ? (
        <Pressable
          accessibilityRole="button"
          onPress={action.onPress}
          className="min-h-cta items-center justify-center rounded-pill bg-primary px-6 py-3 active:scale-pressed active:bg-primary-pressed"
          style={{ marginBottom: insets.bottom }}
        >
          <Text className="text-center font-display text-body text-on-primary">{action.label}</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}
