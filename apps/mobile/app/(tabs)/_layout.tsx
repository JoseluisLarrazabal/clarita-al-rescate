import { color, elevation, radius, typography } from "@clarita/shared/tokens";
import { Tabs } from "expo-router/js-tabs";
import { Bell, ClipboardList, MapPin, ScanSearch, type LucideIcon } from "lucide-react-native";
import { Text, useWindowDimensions, type ColorValue } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const tab = (title: string, Icon: LucideIcon, accessibilityLabel = title) => ({
  title,
  tabBarAccessibilityLabel: accessibilityLabel,
  tabBarIcon: ({ color: tint }: { color: ColorValue }) => <Icon color={tint} size={24} strokeWidth={2} />,
});

export default function TabsLayout() {
  const { fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // La barra crece con la letra del sistema: con texto grande la etiqueta usa dos líneas.
  const lines = fontScale > 1.3 ? 2 : 1;
  const height = 44 + typography.size.meta[1] * fontScale * lines + insets.bottom;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: color.primary,
        tabBarInactiveTintColor: color["ink-2"],
        tabBarStyle: {
          height,
          borderTopWidth: 0,
          borderTopLeftRadius: radius.bar,
          borderTopRightRadius: radius.bar,
          boxShadow: elevation.bar,
        },
        // El activo se distingue por color y también por peso de letra.
        tabBarLabel: ({ focused, color: tint, children }) => (
          <Text
            numberOfLines={lines}
            className={`text-center text-meta ${focused ? "font-text-bold" : "font-text"}`}
            style={{ color: tint }}
          >
            {children}
          </Text>
        ),
      }}
    >
      <Tabs.Screen name="index" options={tab("Cerca", MapPin)} />
      <Tabs.Screen name="buscar" options={tab("Buscar", ScanSearch, "Buscar con foto")} />
      <Tabs.Screen name="mis-avisos" options={tab("Mis avisos", ClipboardList)} />
      <Tabs.Screen name="alertas" options={tab("Alertas", Bell)} />
    </Tabs>
  );
}
