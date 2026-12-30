// Lo que comparten "Vi un perrito" y "Perdí a mi perrito".
import {
  colorNames,
  dogColor,
  dogSize,
  sexNames,
  sizeNames,
  ZONES,
  type DogColor,
  type DogSize,
  type Pending,
} from "@clarita/shared";
import { space, status } from "@clarita/shared/tokens";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { usePreventRemove, useRouter } from "expo-router";
import { CircleAlert } from "lucide-react-native";
import { useEffect, useEffectEvent, useRef, useState, type ComponentRef, type ReactNode, type Ref } from "react";
import { AppState, Linking, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { useLocate } from "../lib/location";
import { dismissNotice, useOutbox } from "../lib/outbox";
import { pickPhotos } from "../lib/photo";
import { problemaUbicacion, textos } from "../lib/textos";
import { Button } from "./Button";
import { Chip } from "./Chip";
import { ConfirmSheet } from "./ConfirmSheet";
import { OutboxCard } from "./OutboxCard";
import { useAnnounce } from "./useAnnounce";
import { ZoneSheet } from "./ZoneSheet";

const capitalize = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
export const openSettings = { label: "Abrir ajustes", onPress: () => void Linking.openSettings() };

/** El formulario, o el estado del aviso en cola: se guarda uno a la vez y se dice al entrar. */
export function ReportFlow({
  kind,
  form,
}: {
  kind: Pending["kind"];
  form: (correcting: Pending | null, onPublished: () => void) => ReactNode;
}) {
  const { ready } = useOutbox();
  return ready ? <Flow kind={kind} form={form} /> : null;
}

function Flow({ kind, form }: Parameters<typeof ReportFlow>[0]) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { item, notice } = useOutbox();
  // Se decide al entrar y al publicar, no con cada cambio de la cola: si lo pendiente se envía solo
  // mientras se mira, la pantalla no puede saltar a un formulario nuevo.
  const [view, setView] = useState<"form" | "status">(
    item && (item.discarding || item.problem !== "fix" || item.kind !== kind) ? "status" : "form",
  );
  const [blocked] = useState(view === "status");

  // Descartado: no queda nada que mostrar.
  const empty = view === "status" && !item && !notice;
  useEffect(() => {
    if (empty) router.dismissTo("/");
  }, [empty, router]);

  // Lo que ya se vio aquí no vuelve a salir en Cerca.
  useEffect(() => () => dismissNotice(), []);

  if (view === "form") return form(item, () => setView("status"));

  return (
    <ScrollView
      className="flex-1 bg-bg"
      contentContainerClassName="grow justify-between gap-4 px-screen"
      contentContainerStyle={{ paddingTop: space[4], paddingBottom: insets.bottom + space[4] }}
    >
      <View className="gap-3">
        {blocked && item && !item.discarding ? (
          <Text className="font-text text-body text-ink-2">{textos.unoALaVez}</Text>
        ) : null}
        {/* Aquí ya está "Volver a Cerca" para cerrar. */}
        <OutboxCard closable={false} onFix={item?.kind === kind ? () => setView("form") : undefined} />
      </View>
      <Button label="Volver a Cerca" onPress={() => router.dismissTo("/")} />
    </ScrollView>
  );
}

type SectionProps = {
  title: string;
  error?: string;
  /** Para llevar el foco del lector de pantalla al primer error. */
  errorRef?: Ref<ComponentRef<typeof Text>>;
  children: ReactNode;
};

export function Section({ title, error, errorRef, children }: SectionProps) {
  return (
    <View className="gap-2">
      <Text accessibilityRole="header" className="font-display text-card text-ink">
        {title}
      </Text>
      {children}
      {error ? <FieldError ref={errorRef} message={error} /> : null}
    </View>
  );
}

// Como el de Input: icono y texto en Perdido.
function FieldError({ message, ref }: { message: string; ref?: Ref<ComponentRef<typeof Text>> }) {
  return (
    <View className="flex-row items-center gap-1">
      <CircleAlert color={status.lost.fill} size={16} strokeWidth={2} />
      <Text ref={ref} accessible className="shrink font-text-semibold text-body text-status-lost">
        {message}
      </Text>
    </View>
  );
}

export type Place = { lat: number; lng: number; zoneId: string | null };

type PlaceProps = {
  place: Place | null;
  onChoose: (place: Place) => void;
  location: ReturnType<typeof useLocate>;
  /** Para qué se pide la ubicación, antes del cuadro del sistema. */
  explanation: string;
};

/** "Mi ubicación" o una zona de la lista (todavía no hay mapa). */
export function PlaceField({ place, onChoose, location, explanation }: PlaceProps) {
  const [sheet, setSheet] = useState(false);
  const zone = ZONES.find((candidate) => candidate.id === place?.zoneId);
  const problem = location.problem ? problemaUbicacion[location.problem] : null;
  useAnnounce(sheet ? null : problem);

  const findMe = () =>
    void location.run().then((found) => {
      if (found) setSheet(false);
    });

  // Al volver de los ajustes con el permiso ya dado, la pantalla no puede seguir diciendo que falta. También se
  // vuelve de la cámara o la galería: ahí no se pisa un lugar elegido ni se repite sola una búsqueda que falló.
  const recheck = useEffectEvent(() => {
    if (!location.problem || location.problem === "failed") return;
    Location.getForegroundPermissionsAsync().then(
      (permission) => {
        if (!permission.granted) return;
        if (place) location.reset();
        else void location.run();
      },
      () => {},
    );
  });
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") recheck();
    });
    return () => subscription.remove();
  }, []);

  return (
    <>
      <View accessibilityRole="radiogroup" accessibilityLabel="Lugar" className="flex-row flex-wrap gap-2">
        <Chip role="radio" label="Mi ubicación" selected={place?.zoneId === null} onPress={findMe} />
        <Chip role="radio" label={zone?.name ?? "Elegir zona"} selected={!!zone} onPress={() => setSheet(true)} />
      </View>
      {location.locating ? (
        <Text className="font-text-semibold text-body text-ink">{textos.buscandoUbicacion}</Text>
      ) : problem ? (
        <Text className="font-text-semibold text-body text-ink">{problem}</Text>
      ) : null}
      {location.problem === "blocked" ? <Button variant="secondary" {...openSettings} /> : null}
      <Text className="font-text text-meta text-ink-2">{place ? textos.privacidadPublicar : explanation}</Text>
      <ZoneSheet
        visible={sheet}
        onClose={() => {
          setSheet(false);
          if (!location.locating) location.reset();
        }}
        selected={zone?.id ?? null}
        onChoose={({ id, lat, lng }) => {
          location.reset();
          onChoose({ lat, lng, zoneId: id });
          setSheet(false);
        }}
        location={location}
        onUseLocation={findMe}
        explanation={explanation}
      />
    </>
  );
}

type TraitsProps = {
  size: DogSize | null;
  onSize: (size: DogSize | null) => void;
  colors: DogColor[];
  onColors: (colors: DogColor[]) => void;
  hasCollar: boolean | null;
  onCollar: (hasCollar: boolean | null) => void;
};

export function TraitChips({ size, onSize, colors, onColors, hasCollar, onCollar }: TraitsProps) {
  return (
    <>
      <View accessibilityRole="radiogroup" accessibilityLabel="Tamaño" className="flex-row flex-wrap gap-2">
        {dogSize.options.map((option) => (
          <Chip
            key={option}
            role="radio"
            label={sizeNames[option]}
            selected={size === option}
            onPress={() => onSize(size === option ? null : option)}
          />
        ))}
      </View>
      <View accessibilityLabel="Color" className="flex-row flex-wrap gap-2">
        {dogColor.options.map((option) => (
          <Chip
            key={option}
            role="checkbox"
            label={capitalize(colorNames[option])}
            selected={colors.includes(option)}
            onPress={() => onColors(colors.includes(option) ? colors.filter((c) => c !== option) : [...colors, option])}
          />
        ))}
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="Collar" className="flex-row flex-wrap gap-2">
        {[true, false].map((option) => (
          <Chip
            key={String(option)}
            role="radio"
            label={option ? "Con collar" : "Sin collar"}
            selected={hasCollar === option}
            onPress={() => onCollar(hasCollar === option ? null : option)}
          />
        ))}
      </View>
    </>
  );
}

type Sex = "male" | "female";

export function SexChips({ sex, onSex }: { sex: Sex | "unknown" | null; onSex: (sex: Sex | null) => void }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Sexo" className="flex-row flex-wrap gap-2">
      {(["male", "female"] as const).map((option) => (
        <Chip
          key={option}
          role="radio"
          label={sexNames[option]}
          selected={sex === option}
          onPress={() => onSex(sex === option ? null : option)}
        />
      ))}
    </View>
  );
}

/** Cámara o galería, con sus permisos. `onPicked` recibe las fotos ya sin EXIF. */
export function usePhotoSource(onPicked: (uris: string[]) => void) {
  const [preparing, setPreparing] = useState(false);
  const [problem, setProblem] = useState<"denied" | "blocked" | "failed" | "several" | "some" | null>(null);
  // Un solo candado para elegir, tomar y publicar: un doble toque llega antes de que el botón se
  // desactive, y no se publica con una foto a medio preparar ni se cambia mientras se guarda.
  const busy = useRef(false);
  const lock = () => !busy.current && (busy.current = true);
  const unlock = () => {
    busy.current = false;
  };

  async function shoot(from: "camera" | "library", max = 1) {
    if (!lock()) return;
    setPreparing(true);
    setProblem(null);
    try {
      if (from === "camera") {
        let permission = await ImagePicker.getCameraPermissionsAsync();
        if (!permission.granted && permission.canAskAgain) {
          permission = await ImagePicker.requestCameraPermissionsAsync();
        }
        if (!permission.granted) return setProblem(permission.canAskAgain ? "denied" : "blocked");
      }
      const { uris, failed } = await pickPhotos(from, max);
      if (uris.length) onPicked(uris);
      if (failed) setProblem("some");
    } catch {
      setProblem(max > 1 ? "several" : "failed");
    } finally {
      unlock();
      setPreparing(false);
    }
  }

  const recheck = useEffectEvent(() => {
    if (problem !== "denied" && problem !== "blocked") return;
    ImagePicker.getCameraPermissionsAsync().then(
      (permission) => permission.granted && setProblem(null),
      () => {},
    );
  });
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") recheck();
    });
    return () => subscription.remove();
  }, []);

  const message =
    problem === "failed"
      ? textos.fallaFoto
      : problem === "several"
        ? textos.fallaronLasFotos
        : problem === "some"
          ? textos.algunasFotosFallaron
          : problem
            ? textos.camaraNegada
            : textos.permisoCamara;
  useAnnounce(problem ? message : null);

  return { preparing, problem, message, shoot, lock, unlock };
}

type GuardProps = { dirty: boolean; title: string; message: string; onLeave: () => void };

/** Pregunta antes de salir con cambios. Devuelve la hoja, que la pantalla tiene que pintar. */
export function useLeaveGuard({ dirty, title, message, onLeave }: GuardProps) {
  // Salir de verdad: repite la navegación que se detuvo.
  const [leave, setLeave] = useState<(() => void) | null>(null);
  const [leaving, setLeaving] = useState(false);
  // Despachar `data.action` a secas vuelve a quedar detenido: hay que usar `repeat`.
  usePreventRemove(dirty && !leaving, ({ repeat }) => setLeave(() => repeat));

  return (
    <ConfirmSheet
      visible={leave !== null && !leaving}
      title={title}
      message={message}
      confirmLabel="Salir"
      onCancel={() => setLeave(null)}
      onConfirm={() => {
        setLeaving(true);
        onLeave();
        leave?.();
      }}
    />
  );
}
