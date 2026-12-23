import {
  colorNames,
  dogColor,
  dogSize,
  HOURS_AGO,
  NOTE_MAX,
  sizeNames,
  ZONES,
  type DogColor,
  type Pending,
  type SightingDraft,
} from "@clarita/shared";
import { radius, space } from "@clarita/shared/tokens";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { Stack, usePreventRemove, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { Camera } from "lucide-react-native";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { AppState, KeyboardAvoidingView, Linking, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "../components/Button";
import { Chip } from "../components/Chip";
import { ConfirmSheet } from "../components/ConfirmSheet";
import { EmptyState } from "../components/EmptyState";
import { Input } from "../components/Input";
import { OutboxCard } from "../components/OutboxCard";
import { useAnnounce } from "../components/useAnnounce";
import { ZoneSheet } from "../components/ZoneSheet";
import { EXACT, useLocate } from "../lib/location";
import { dismissNotice, enqueue, photoFile, useOutbox } from "../lib/outbox";
import { discardTemp, pickPhoto } from "../lib/photo";
import { problemaUbicacion, textos } from "../lib/textos";

const whenLabels = { 0: "Ahora", 1: "Hace 1\u00a0h", 3: "Hace 3\u00a0h", 24: "Ayer" };
const capitalize = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

export default function ViUnPerrito() {
  const { ready } = useOutbox();
  return (
    <>
      <Stack.Screen options={{ title: textos.viUnPerrito }} />
      {ready ? <Flow /> : null}
    </>
  );
}

function Flow() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { item, notice } = useOutbox();
  // Se decide al entrar y al publicar, no con cada cambio de la cola: si lo pendiente se envía solo
  // mientras se mira, la pantalla no puede saltar a una foto nueva.
  const [view, setView] = useState<"form" | "status">(
    item && (item.discarding || item.problem !== "fix") ? "status" : "form",
  );
  const [blocked] = useState(view === "status");

  // Descartado: no queda nada que mostrar.
  const empty = view === "status" && !item && !notice;
  useEffect(() => {
    if (empty) router.dismissTo("/");
  }, [empty, router]);

  // Lo que ya se vio aquí no vuelve a salir en Cerca.
  useEffect(() => () => dismissNotice(), []);

  if (view === "form") return <Form correcting={item} onPublished={() => setView("status")} />;

  return (
    <ScrollView
      className="flex-1 bg-bg"
      contentContainerClassName="grow justify-between gap-4 px-screen"
      contentContainerStyle={{ paddingTop: space[4], paddingBottom: insets.bottom + space[4] }}
    >
      <View className="gap-3">
        {blocked && item && !item.discarding ? <Text className="font-text text-body text-ink-2">{textos.unoALaVez}</Text> : null}
        {/* Aquí ya está "Volver a Cerca" para cerrar. */}
        <OutboxCard closable={false} onFix={() => setView("form")} />
      </View>
      <Button label="Volver a Cerca" onPress={() => router.dismissTo("/")} />
    </ScrollView>
  );
}

type Place = Pick<SightingDraft, "lat" | "lng" | "zoneId">;

function Form({ correcting, onPublished }: { correcting: Pending | null; onPublished: () => void }) {
  // Fijo desde que se abre: un pendiente que aparezca después no es el que se está corrigiendo.
  const [initial] = useState(correcting);
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();

  const [photo, setPhoto] = useState(initial ? photoFile(initial).uri : null);
  const [preparing, setPreparing] = useState(false);
  const [photoProblem, setPhotoProblem] = useState<"denied" | "blocked" | "failed" | null>(null);
  const [place, setPlace] = useState<Place | null>(
    initial ? { lat: initial.lat, lng: initial.lng, zoneId: initial.zoneId } : null,
  );
  const [hoursAgo, setHoursAgo] = useState<SightingDraft["hoursAgo"]>(initial?.hoursAgo ?? 0);
  // Al corregir se conserva la hora guardada salvo que se toque "cuándo".
  const [retimed, setRetimed] = useState(!initial);
  const [size, setSize] = useState(initial?.size ?? null);
  const [colors, setColors] = useState<DogColor[]>(initial?.colors ?? []);
  const [hasCollar, setHasCollar] = useState(initial?.hasCollar ?? null);
  const [note, setNote] = useState(initial?.note ?? "");
  const [sheet, setSheet] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveProblem, setSaveProblem] = useState<string | null>(null);
  // Salir de verdad: repite la navegación que se detuvo.
  const [leave, setLeave] = useState<(() => void) | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [published, setPublished] = useState(false);
  // Un doble toque llega antes de que el botón se desactive.
  const busy = useRef(false);

  const location = useLocate(
    ({ latitude, longitude }) => setPlace({ lat: latitude, lng: longitude, zoneId: null }),
    EXACT,
  );

  const values = JSON.stringify([photo, place, hoursAgo, retimed, size, colors, hasCollar, note]);
  const [first] = useState(values);
  const dirty = initial ? values !== first : photo !== null;
  // Despachar `data.action` a secas vuelve a quedar detenido: hay que usar `repeat`.
  usePreventRemove(dirty && !published && !leaving, ({ repeat }) => setLeave(() => repeat));

  async function shoot(from: "camera" | "library") {
    if (busy.current) return;
    busy.current = true;
    setPhotoProblem(null);
    try {
      if (from === "camera") {
        let permission = await ImagePicker.getCameraPermissionsAsync();
        if (!permission.granted && permission.canAskAgain) {
          permission = await ImagePicker.requestCameraPermissionsAsync();
        }
        if (!permission.granted) return setPhotoProblem(permission.canAskAgain ? "denied" : "blocked");
      }
      setPreparing(true);
      const uri = await pickPhoto(from);
      if (uri) {
        if (photo) discardTemp(photo);
        setPhoto(uri);
      }
    } catch {
      setPhotoProblem("failed");
    } finally {
      busy.current = false;
      setPreparing(false);
    }
  }

  // Lo que ya tiene permiso arranca solo.
  const openCamera = useEffectEvent(() => {
    if (initial) return;
    ImagePicker.getCameraPermissionsAsync().then(
      (permission) => permission.granted && void shoot("camera"),
      () => {},
    );
  });
  useEffect(() => openCamera(), []);

  // Recién con la foto en mano: con la cámara encima la app no está a la vista y Android no le
  // entrega la posición, así que pedirla antes termina en fallo.
  const findPlace = useEffectEvent(() => {
    if (initial || place) return;
    Location.getForegroundPermissionsAsync().then(
      (permission) => permission.granted && void location.run(),
      () => {},
    );
  });
  useEffect(() => {
    if (photo) findPlace();
  }, [photo]);

  // Al volver de los ajustes con el permiso ya dado, la pantalla no puede seguir diciendo que falta.
  const recheck = useEffectEvent(() => {
    if (photoProblem === "denied" || photoProblem === "blocked") {
      ImagePicker.getCameraPermissionsAsync().then(
        (permission) => permission.granted && setPhotoProblem(null),
        () => {},
      );
    }
    if (location.problem) {
      Location.getForegroundPermissionsAsync().then(
        (permission) => permission.granted && void location.run(),
        () => {},
      );
    }
  });
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") recheck();
    });
    return () => subscription.remove();
  }, []);

  async function publish() {
    if (busy.current || !photo || !place) return;
    busy.current = true;
    setSaving(true);
    setSaveProblem(null);
    const fail = (message: string) => {
      setSaveProblem(message);
      busy.current = false;
      setSaving(false);
    };
    try {
      const seenAt =
        !retimed && initial ? initial.seenAt : new Date(Date.now() - hoursAgo * 3_600_000).toISOString();
      const draft = { ...place, hoursAgo, seenAt, size, colors, hasCollar, note };
      if (!(await enqueue(draft, photo, initial?.clientRef))) return fail(textos.unoALaVez);
      setPublished(true);
      onPublished();
    } catch {
      fail(textos.fallaGuardar);
    }
  }

  const confirm = (
    <ConfirmSheet
      visible={leave !== null && !leaving}
      title={initial ? textos.salirSinCambios : textos.salirSinPublicar}
      message={initial ? textos.salirSinCambiosDetalle : textos.salirSinPublicarDetalle}
      confirmLabel="Salir"
      onCancel={() => setLeave(null)}
      onConfirm={() => {
        setLeaving(true);
        if (photo) discardTemp(photo);
        leave?.();
      }}
    />
  );

  const photoMessage =
    photoProblem === "failed"
      ? textos.fallaFoto
      : photoProblem
        ? textos.camaraNegada
        : textos.permisoCamara;
  useAnnounce(photoProblem ? photoMessage : null);
  const locationProblem = location.problem ? problemaUbicacion[location.problem] : null;
  useAnnounce(sheet ? null : locationProblem);
  useAnnounce(saveProblem);

  const openSettings = { label: "Abrir ajustes", onPress: () => void Linking.openSettings() };

  if (!photo) {
    const denied = photoProblem === "denied" || photoProblem === "blocked";
    const camera = { label: "Tomar foto", onPress: () => void shoot("camera"), loading: preparing };
    const library = { label: "Elegir de la galería", onPress: () => void shoot("library"), loading: preparing };
    return (
      <EmptyState
        icon={Camera}
        message={photoMessage}
        action={denied ? library : camera}
        secondaryAction={photoProblem === "blocked" ? openSettings : denied ? camera : library}
      />
    );
  }

  const zone = ZONES.find((candidate) => candidate.id === place?.zoneId);
  const findMe = () =>
    void location.run().then((found) => {
      if (found) setSheet(false);
    });

  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={headerHeight} className="flex-1 bg-bg">
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="gap-5 px-screen pb-4"
        contentContainerStyle={{ paddingTop: space[2] }}
      >
        <View className="gap-3">
          <Image
            source={photo}
            cachePolicy="none"
            contentFit="cover"
            accessible
            accessibilityLabel="Foto del perrito"
            style={{ width: "100%", height: 200, borderRadius: radius.card }}
          />
          <View className="flex-row flex-wrap gap-2">
            <View className="grow">
              <Button variant="secondary" label="Tomar otra" loading={preparing} onPress={() => void shoot("camera")} />
            </View>
            <View className="grow">
              <Button variant="secondary" label="Galería" disabled={preparing} onPress={() => void shoot("library")} />
            </View>
          </View>
          {photoProblem ? <Text className="font-text text-body text-ink">{photoMessage}</Text> : null}
        </View>

        <Section title="¿Dónde lo viste?">
          <View accessibilityRole="radiogroup" accessibilityLabel="Lugar" className="flex-row flex-wrap gap-2">
            <Chip role="radio" label="Mi ubicación" selected={place?.zoneId === null} onPress={findMe} />
            <Chip role="radio" label={zone?.name ?? "Elegir zona"} selected={!!zone} onPress={() => setSheet(true)} />
          </View>
          {location.locating ? (
            <Text className="font-text-semibold text-body text-ink">{textos.buscandoUbicacion}</Text>
          ) : locationProblem ? (
            <Text className="font-text-semibold text-body text-ink">{locationProblem}</Text>
          ) : null}
          {location.problem === "blocked" ? <Button variant="secondary" {...openSettings} /> : null}
          <Text className="font-text text-meta text-ink-2">
            {place ? textos.privacidadPublicar : textos.permisoUbicacionPublicar}
          </Text>
        </Section>

        <Section title="¿Cuándo?">
          <View accessibilityRole="radiogroup" accessibilityLabel="Cuándo" className="flex-row flex-wrap gap-2">
            {HOURS_AGO.map((hours) => (
              <Chip
                key={hours}
                role="radio"
                label={whenLabels[hours]}
                selected={hoursAgo === hours}
                onPress={() => {
                  setHoursAgo(hours);
                  setRetimed(true);
                }}
              />
            ))}
          </View>
        </Section>

        <Section title="Señas (opcional)">
          <View accessibilityRole="radiogroup" accessibilityLabel="Tamaño" className="flex-row flex-wrap gap-2">
            {dogSize.options.map((option) => (
              <Chip
                key={option}
                role="radio"
                label={sizeNames[option]}
                selected={size === option}
                onPress={() => setSize(size === option ? null : option)}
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
                onPress={() =>
                  setColors(colors.includes(option) ? colors.filter((c) => c !== option) : [...colors, option])
                }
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
                onPress={() => setHasCollar(hasCollar === option ? null : option)}
              />
            ))}
          </View>
        </Section>

        <Input
          label="Nota (opcional)"
          value={note}
          onChangeText={setNote}
          maxLength={NOTE_MAX}
          multiline
          style={{ minHeight: 88, textAlignVertical: "top" }}
        />
      </ScrollView>

      <View className="gap-2 px-screen pt-2" style={{ paddingBottom: insets.bottom + space[3] }}>
        {saveProblem ? <Text className="font-text-semibold text-body text-ink">{saveProblem}</Text> : null}
        {place ? null : <Text className="text-center font-text text-meta text-ink-2">{textos.faltaLugar}</Text>}
        <Button label={textos.publicar} disabled={!place || preparing} loading={saving} onPress={() => void publish()} />
      </View>

      <ZoneSheet
        visible={sheet}
        onClose={() => {
          setSheet(false);
          if (!location.locating) location.reset();
        }}
        selected={zone?.id ?? null}
        onChoose={({ id, lat, lng }) => {
          location.reset();
          setPlace({ lat, lng, zoneId: id });
          setSheet(false);
        }}
        location={location}
        onUseLocation={findMe}
        explanation={textos.permisoUbicacionPublicar}
      />
      {confirm}
    </KeyboardAvoidingView>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-2">
      <Text accessibilityRole="header" className="font-display text-card text-ink">
        {title}
      </Text>
      {children}
    </View>
  );
}
