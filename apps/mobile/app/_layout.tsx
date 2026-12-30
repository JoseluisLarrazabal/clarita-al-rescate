import "../global.css";

import { Figtree_500Medium } from "@expo-google-fonts/figtree/500Medium";
import { Figtree_600SemiBold } from "@expo-google-fonts/figtree/600SemiBold";
import { Figtree_700Bold } from "@expo-google-fonts/figtree/700Bold";
import { Gabarito_700Bold } from "@expo-google-fonts/gabarito/700Bold";
import { Gabarito_800ExtraBold } from "@expo-google-fonts/gabarito/800ExtraBold";
import { color, typography } from "@clarita/shared/tokens";
import { QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { DefaultTheme, SplashScreen, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { Text } from "react-native";

import { CenterProvider } from "../lib/center";
import { queryClient } from "../lib/query";
import { textos } from "../lib/textos";
// Se importa aquí para que la cola envíe lo pendiente desde que la app abre.
import "../lib/outbox";
// Y la cuenta: al abrir borra un correo pendiente ya vencido.
import "../lib/account";

SplashScreen.preventAutoHideAsync();

// Un deep link en frío deja las tabs debajo, para que "atrás" tenga adónde ir.
export const unstable_settings = { anchor: "(tabs)" };

const font = (fontFamily: string) => ({ fontFamily, fontWeight: "normal" as const });

// La barra no crece en alto: sin tope, con la letra al 200 % un título largo se corta.
const cappedTitle = ({ children }: { children: string }) => (
  <Text
    accessibilityRole="header"
    maxFontSizeMultiplier={1.5}
    className="font-display text-ink"
    style={{ fontSize: 20 }}
  >
    {children}
  </Text>
);

const theme = {
  ...DefaultTheme,
  colors: {
    primary: color.primary,
    background: color.bg,
    card: color.surface,
    text: color.ink,
    border: color.surface,
    notification: color.primary,
  },
  fonts: {
    regular: font(typography.family.text),
    medium: font(typography.family["text-semibold"]),
    bold: font(typography.family["text-bold"]),
    heavy: font(typography.family["display-extra"]),
  },
};

export default function RootLayout() {
  // useFonts y no el plugin de expo-font: el plugin no funciona en Expo Go.
  const [loaded, error] = useFonts({
    Gabarito_700Bold,
    Gabarito_800ExtraBold,
    Figtree_500Medium,
    Figtree_600SemiBold,
    Figtree_700Bold,
  });

  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync();
  }, [loaded, error]);

  // Si una fuente falla, se sigue con la del sistema antes que quedarse en el splash.
  if (!loaded && !error) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <CenterProvider>
        <ThemeProvider value={theme}>
          <Stack
            screenOptions={{
              headerShadowVisible: false,
              headerTitleStyle: { fontFamily: typography.family.display },
              headerStyle: { backgroundColor: color.bg },
              headerBackButtonDisplayMode: "minimal",
              // iOS: VoiceOver y el menú del botón leen este título; sin él leen "(tabs)".
              headerBackTitle: "Volver",
              // Con la fuente del tema, iOS anterior a 26 ignora "minimal" y muestra el título.
              headerBackTitleStyle: { fontFamily: "System" },
            }}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="a/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="vi" options={{ title: textos.viUnPerrito }} />
            <Stack.Screen name="perdi" options={{ title: textos.perdi, headerTitle: cappedTitle }} />
            <Stack.Screen name="mio/[id]/index" options={{ title: textos.tuAviso, headerTitle: cappedTitle }} />
            <Stack.Screen name="mio/[id]/editar" options={{ title: textos.editarAviso, headerTitle: cappedTitle }} />
            <Stack.Screen name="mio/[id]/parecidos" options={{ title: textos.parecidos, headerTitle: cappedTitle }} />
            <Stack.Screen name="entrar" options={{ title: textos.entrar }} />
            <Stack.Screen name="perfil" options={{ title: "Tu perfil" }} />
            <Stack.Screen name="+not-found" options={{ title: "" }} />
            <Stack.Screen name="catalogo" options={{ title: __DEV__ ? "Catálogo" : "" }} />
          </Stack>
          <StatusBar style="dark" />
        </ThemeProvider>
      </CenterProvider>
    </QueryClientProvider>
  );
}
