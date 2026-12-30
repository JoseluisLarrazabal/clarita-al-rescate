import { HOURS_AGO, NOTE_MAX, type DogColor, type Pending, type SightingDraft } from "@clarita/shared";
import { radius, space } from "@clarita/shared/tokens";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { Stack } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { Camera } from "lucide-react-native";
import { useEffect, useEffectEvent, useState } from "react";
import { KeyboardAvoidingView, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "../components/Button";
import { Chip } from "../components/Chip";
import { EmptyState } from "../components/EmptyState";
import { Input } from "../components/Input";
import {
  openSettings,
  PlaceField,
  ReportFlow,
  Section,
  TraitChips,
  useLeaveGuard,
  usePhotoSource,
  type Place,
} from "../components/ReportForm";
import { useAnnounce } from "../components/useAnnounce";
import { EXACT, useLocate } from "../lib/location";
import { enqueue, photoFile } from "../lib/outbox";
import { discardTemp } from "../lib/photo";
import { textos } from "../lib/textos";

const whenLabels = { 0: "Ahora", 1: "Hace 1\u00a0h", 3: "Hace 3\u00a0h", 24: "Ayer" };

export default function ViUnPerrito() {
  return (
    <>
      <Stack.Screen options={{ title: textos.viUnPerrito }} />
      <ReportFlow
        kind="sighted"
        form={(item, onPublished) => (
          <Form correcting={item?.kind === "sighted" ? item : null} onPublished={onPublished} />
        )}
      />
    </>
  );
}

type Sighting = Extract<Pending, { kind: "sighted" }>;

function Form({ correcting, onPublished }: { correcting: Sighting | null; onPublished: () => void }) {
  // Fijo desde que se abre: un pendiente que aparezca después no es el que se está corrigiendo.
  const [initial] = useState(correcting);
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();

  const [photo, setPhoto] = useState(initial ? photoFile(initial.photos[0]!.file).uri : null);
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
  const [saving, setSaving] = useState(false);
  const [saveProblem, setSaveProblem] = useState<string | null>(null);
  const [published, setPublished] = useState(false);
  useAnnounce(saveProblem);

  const location = useLocate(
    ({ latitude, longitude }) => setPlace({ lat: latitude, lng: longitude, zoneId: null }),
    EXACT,
  );

  const source = usePhotoSource(([uri]) => {
    if (photo) discardTemp(photo);
    setPhoto(uri!);
  });
  const { preparing, shoot } = source;

  const values = JSON.stringify([photo, place, hoursAgo, retimed, size, colors, hasCollar, note]);
  const [first] = useState(values);
  const confirm = useLeaveGuard({
    dirty: !published && (initial ? values !== first : photo !== null),
    title: initial ? textos.salirSinCambios : textos.salirSinPublicar,
    message: initial ? textos.salirSinCambiosDetalle : textos.salirSinPublicarDetalle,
    onLeave: () => {
      if (photo) discardTemp(photo);
    },
  });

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

  async function publish() {
    if (!photo || !place || !source.lock()) return;
    setSaving(true);
    setSaveProblem(null);
    const fail = (message: string) => {
      setSaveProblem(message);
      source.unlock();
      setSaving(false);
    };
    try {
      const seenAt =
        !retimed && initial ? initial.seenAt : new Date(Date.now() - hoursAgo * 3_600_000).toISOString();
      const draft = { kind: "sighted" as const, ...place, hoursAgo, seenAt, size, colors, hasCollar, note };
      if (!(await enqueue(draft, [photo], initial?.clientRef))) return fail(textos.unoALaVez);
      setPublished(true);
      onPublished();
    } catch {
      fail(textos.fallaGuardar);
    }
  }

  if (!photo) {
    const denied = source.problem === "denied" || source.problem === "blocked";
    const camera = { label: "Tomar foto", onPress: () => void shoot("camera"), loading: preparing };
    const library = { label: "Elegir de la galería", onPress: () => void shoot("library"), loading: preparing };
    return (
      <EmptyState
        icon={Camera}
        message={source.message}
        action={denied ? library : camera}
        secondaryAction={source.problem === "blocked" ? openSettings : denied ? camera : library}
      />
    );
  }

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
              <Button
                variant="secondary"
                label="Tomar otra"
                loading={preparing}
                disabled={saving}
                onPress={() => void shoot("camera")} />
            </View>
            <View className="grow">
              <Button
                variant="secondary"
                label="Galería"
                disabled={preparing || saving}
                onPress={() => void shoot("library")} />
            </View>
          </View>
          {source.problem ? <Text className="font-text text-body text-ink">{source.message}</Text> : null}
        </View>

        <Section title="¿Dónde lo viste?">
          <PlaceField
            place={place}
            onChoose={setPlace}
            location={location}
            explanation={textos.permisoUbicacionPublicar}
          />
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
          <TraitChips
            size={size}
            onSize={setSize}
            colors={colors}
            onColors={setColors}
            hasCollar={hasCollar}
            onCollar={setHasCollar}
          />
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
        {preparing ? <Text className="text-center font-text text-meta text-ink-2">{textos.preparandoFoto}</Text> : null}
        <Button label={textos.publicar} disabled={!place || preparing} loading={saving} onPress={() => void publish()} />
      </View>

      {confirm}
    </KeyboardAvoidingView>
  );
}
