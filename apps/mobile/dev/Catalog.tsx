import { status } from "@clarita/shared/tokens";
import { Camera, X } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { Image, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "../components/Button";
import { Chip } from "../components/Chip";
import { IconButton } from "../components/IconButton";
import { Input } from "../components/Input";
import { ReportCard, ReportCardSkeleton } from "../components/ReportCard";
import { Sheet } from "../components/Sheet";
import { StatusBadge } from "../components/StatusBadge";
import { Toast } from "../components/Toast";

// Datos de ejemplo: solo existen en este catálogo de desarrollo.
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const photo = Image.resolveAssetSource(require("../assets/icon.png"))?.uri ?? null;
const reports = [
  { id: "1", kind: "lost", name: "Toby", seen_at: ago(130), distance_m: 1200, photoUrl: photo },
  { id: "2", kind: "sighted", name: null, seen_at: ago(40), distance_m: 320, photoUrl: null },
  {
    id: "3",
    kind: "sheltered",
    name: "Canela de los Ángeles",
    seen_at: ago(3 * 24 * 60),
    distance_m: 2800,
    photoUrl: "http://127.0.0.1:1/rota.jpg",
  },
] as const;

export function Catalog() {
  const insets = useSafeAreaInsets();
  const [size, setSize] = useState("Mediano");
  const [colors, setColors] = useState<string[]>(["Café"]);
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string } | null>(null);
  const [text, setText] = useState("");
  const say = (message: string) => () => setToast({ text: message });

  return (
    <View className="flex-1 bg-bg">
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="gap-3 px-screen py-4"
        contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}
      >
        <Section title="Botones">
          <Button label="Vi un perrito" onPress={say("Primario")} />
          <Button label="Publicar avistamiento" onPress={say("Cargando")} loading />
          <Button label="Solicitar contacto" onPress={say("Deshabilitado")} disabled />
          <Button label="Perdí a mi perrito" onPress={say("Secundario")} variant="secondary" />
          <Button label="Buscar con foto" onPress={say("Cargando")} variant="secondary" loading />
          <Button label="Compartir aviso" onPress={say("Deshabilitado")} variant="secondary" disabled />
          <Button label="Ampliar la zona" onPress={say("Terciario")} variant="tertiary" />
          <Button label="Elegir zona" onPress={say("Deshabilitado")} variant="tertiary" disabled />
          <View className="flex-row gap-3">
            <IconButton icon={Camera} label="Cambiar foto" onPress={say("Icono")} />
            <IconButton icon={X} label="Quitar foto" onPress={say("Icono")} disabled />
          </View>
        </Section>

        <Section title="Campos">
          <Input label="Nombre" help="Como responde cuando lo llamas." value={text} onChangeText={setText} />
          <Input label="WhatsApp" error="Escribe un número de Bolivia." defaultValue="123" keyboardType="phone-pad" />
          <Input label="Ubicación" defaultValue="Cala Cala" editable={false} />
        </Section>

        <Section title="Una opción">
          <View accessibilityRole="radiogroup" accessibilityLabel="Tamaño" className="flex-row flex-wrap gap-2">
            {["Pequeño", "Mediano", "Grande"].map((option) => (
              <Chip key={option} role="radio" label={option} selected={size === option} onPress={() => setSize(option)} />
            ))}
          </View>
        </Section>

        <Section title="Varias opciones">
          <View className="flex-row flex-wrap gap-2">
            {["Café", "Negro", "Blanco"].map((option) => (
              <Chip
                key={option}
                role="checkbox"
                label={option}
                selected={colors.includes(option)}
                onPress={() =>
                  setColors((all) => (all.includes(option) ? all.filter((c) => c !== option) : [...all, option]))
                }
              />
            ))}
            <Chip role="checkbox" label="Gris" selected={false} onPress={say("Deshabilitado")} disabled />
          </View>
        </Section>

        <Section title="Estados">
          <View className="flex-row flex-wrap gap-2">
            {(Object.keys(status) as (keyof typeof status)[]).map((name) => (
              <StatusBadge key={name} name={name} />
            ))}
          </View>
        </Section>

        <Section title="Tarjetas">
          {reports.map(({ photoUrl, ...report }) => (
            <ReportCard key={report.id} report={report} photoUrl={photoUrl} onPress={say("Tarjeta")} />
          ))}
          <ReportCardSkeleton />
        </Section>

        <Section title="Hoja y aviso corto">
          <Button label="Abrir la hoja" onPress={() => setOpen(true)} />
          <Button label="Mostrar aviso corto" variant="secondary" onPress={say("Guardamos tu aviso.")} />
        </Section>
      </ScrollView>

      <Sheet visible={open} onClose={() => setOpen(false)} title="Solicitar contacto">
        <Text className="font-text text-body text-ink-2">Nunca pagues por adelantado para recuperar a tu perrito.</Text>
        <Input label="Mensaje" multiline />
        <Button label="Enviar solicitud" onPress={() => setOpen(false)} />
      </Sheet>
      <Toast message={toast} onHide={() => setToast(null)} />
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-3">
      <Text accessibilityRole="header" className="font-display text-card text-ink">
        {title}
      </Text>
      {children}
    </View>
  );
}
