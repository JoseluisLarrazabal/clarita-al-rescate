import {
  dayInput,
  daysAgo,
  DESCRIPTION_MAX,
  DOG_NAME_MAX,
  maskDay,
  parseDay,
  PHOTOS_MAX,
  QUESTION_MAX,
  sexNames,
  type DogColor,
  type LostDraft,
  type Pending,
} from "@clarita/shared";
import { space } from "@clarita/shared/tokens";
import { Stack } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { UserRound } from "lucide-react-native";
import { useEffect, useEffectEvent, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { KeyboardAvoidingView, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "../components/Button";
import { Chip } from "../components/Chip";
import { EmptyState } from "../components/EmptyState";
import { focusReader } from "../components/focusReader";
import { Input } from "../components/Input";
import { PhotoList } from "../components/PhotoList";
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
import { canWrite, useAccount } from "../lib/account";
import { EXACT, useLocate } from "../lib/location";
import { enqueue, photoFile } from "../lib/outbox";
import { discardTemp } from "../lib/photo";
import { useRequireAccount } from "../lib/requireAccount";
import { textos } from "../lib/textos";

const DAYS = [
  [0, "Hoy"],
  [1, "Ayer"],
  [3, "Hace 3\u00a0días"],
  [7, "Hace 1\u00a0semana"],
] as const;

type Lost = Extract<Pending, { kind: "lost" }>;

export default function PerdiAMiPerrito() {
  return (
    <>
      <Stack.Screen options={{ title: textos.perdi }} />
      <ReportFlow
        kind="lost"
        form={(item, onPublished) => (
          <AccountGate>
            <Form correcting={item?.kind === "lost" ? item : null} onPublished={onPublished} />
          </AccountGate>
        )}
      />
    </>
  );
}

/** Abre "Entrar" una vez; al volver con cuenta, el formulario está ahí sin tocar nada más. */
function AccountGate({ children }: { children: ReactNode }) {
  const account = useAccount();
  const requireAccount = useRequireAccount();
  const can = canWrite(account);
  // Una vez abierto, el formulario no se desmonta: lo escrito no se pierde si la sesión se cierra.
  const [open, setOpen] = useState(can);
  if (can && !open) setOpen(true);

  const known = account.status !== "loading";
  const ask = useEffectEvent(() => void requireAccount());
  useEffect(() => {
    if (known) ask();
  }, [known]);

  if (open) return children;
  if (!known) return <EmptyState icon={UserRound} message={textos.revisandoCuenta} announce />;
  return (
    <EmptyState
      icon={UserRound}
      message={textos.perdiSinCuenta}
      action={{ label: textos.entrarConCorreo, onPress: () => void requireAccount() }}
      announce
    />
  );
}

function Form({ correcting, onPublished }: { correcting: Lost | null; onPublished: () => void }) {
  // Fijo desde que se abre: un pendiente que aparezca después no es el que se está corrigiendo.
  const [initial] = useState(correcting);
  const requireAccount = useRequireAccount();
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();

  const [photos, setPhotos] = useState<string[]>(
    () => initial?.photos.map((photo) => photoFile(photo.file).uri) ?? [],
  );
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [question, setQuestion] = useState(initial?.question ?? "");
  const [place, setPlace] = useState<Place | null>(
    initial ? { lat: initial.lat, lng: initial.lng, zoneId: initial.zoneId } : null,
  );
  // Sin valor de entrada: la fecha es obligatoria y no se supone. Al corregir, la guardada como fecha.
  const [when, setWhen] = useState<(typeof DAYS)[number][0] | "other" | null>(initial ? "other" : null);
  const [day, setDay] = useState(initial ? dayInput(initial.seenAt) : "");
  const [retimed, setRetimed] = useState(!initial);
  const [size, setSize] = useState(initial?.size ?? null);
  const [sex, setSex] = useState(initial?.sex ?? null);
  const [colors, setColors] = useState<DogColor[]>(initial?.colors ?? []);
  const [hasCollar, setHasCollar] = useState(initial?.hasCollar ?? null);
  // Cuántas veces se intentó publicar: desde la primera se muestran los errores.
  const [attempts, setAttempts] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveProblem, setSaveProblem] = useState<string | null>(null);
  const [published, setPublished] = useState(false);
  useAnnounce(saveProblem);

  const location = useLocate(
    ({ latitude, longitude }) => setPlace({ lat: latitude, lng: longitude, zoneId: null }),
    EXACT,
  );
  const source = usePhotoSource((uris) => setPhotos((current) => [...current, ...uris]));

  const values = JSON.stringify([photos, name, description, question, place, when, day, size, sex, colors, hasCollar]);
  const [first] = useState(values);
  const confirm = useLeaveGuard({
    dirty: !published && values !== first,
    title: initial ? textos.salirSinCambios : textos.salirSinPublicar,
    message: initial ? textos.salirSinCambiosDetalle : textos.salirSinPublicarDetalle,
    onLeave: () => photos.forEach(discardTemp),
  });

  const seenAt = () => {
    if (initial && !retimed) return initial.seenAt;
    if (when === "other") return parseDay(day);
    return when === null ? null : daysAgo(when);
  };
  const chosenDay = when === "other" ? seenAt() : null;
  const errors = attempts
    ? {
        photos: photos.length ? undefined : textos.faltaFoto,
        place: place ? undefined : textos.faltaLugarPerdido,
        date: when === null ? textos.faltaFecha : undefined,
      }
    : {};
  const dayError =
    when === "other" && !chosenDay && (attempts > 0 || day.length === 10) ? textos.fechaMal : undefined;

  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const tops = useRef({ photos: 0, place: 0, date: 0 });
  const photosError = useRef<ComponentRef<typeof Text>>(null);
  const placeError = useRef<ComponentRef<typeof Text>>(null);
  const dateError = useRef<ComponentRef<typeof Text>>(null);
  const dayField = useRef<ComponentRef<typeof TextInput>>(null);
  const photosHelp = useRef<ComponentRef<typeof Text>>(null);

  // Lleva a la vista, y al lector de pantalla, el primer campo que falta.
  const showFirstError = useEffectEvent(() => {
    const field = errors.photos ? "photos" : errors.place ? "place" : errors.date || dayError ? "date" : null;
    if (!field) return;
    scroll.current?.scrollTo({ y: tops.current[field] });
    if (field === "date" && dayError) return dayField.current?.focus();
    const target = { photos: photosError, place: placeError, date: dateError }[field].current;
    if (target) return focusReader(target);
  });
  useEffect(() => {
    if (attempts) return showFirstError();
  }, [attempts]);

  async function publish() {
    const date = seenAt();
    if (!photos.length || !place || !date) return setAttempts((n) => n + 1);
    // La sesión pudo cerrarse con el formulario abierto: se entra y lo escrito sigue aquí.
    if (!requireAccount() || !source.lock()) return;
    setSaving(true);
    setSaveProblem(null);
    const fail = (message: string) => {
      setSaveProblem(message);
      source.unlock();
      setSaving(false);
    };
    try {
      const draft: LostDraft = {
        kind: "lost",
        ...place,
        seenAt: date,
        name,
        description,
        question,
        size,
        sex,
        colors,
        hasCollar,
      };
      if (!(await enqueue(draft, photos, initial?.clientRef))) return fail(textos.unoALaVez);
      setPublished(true);
      onPublished();
    } catch {
      fail(textos.fallaGuardar);
    }
  }

  const free = PHOTOS_MAX - photos.length;

  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={headerHeight} className="flex-1 bg-bg">
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="gap-5 px-screen pb-4"
        contentContainerStyle={{ paddingTop: space[2] }}
      >
        <View onLayout={(event) => (tops.current.photos = event.nativeEvent.layout.y)}>
          <Section title={textos.fotos} error={errors.photos} errorRef={photosError}>
            <Text ref={photosHelp} accessible className="font-text text-meta text-ink-2">
              {textos.fotosAyuda}
            </Text>
            <PhotoList
              photos={photos}
              onChange={setPhotos}
              disabled={saving}
              onNewCover={() => scroll.current?.scrollTo({ y: tops.current.photos })}
              emptyFocus={photosHelp}
            />
            {free > 0 ? (
              <View className="gap-2">
                <Button
                  variant="secondary"
                  label="Elegir de la galería"
                  loading={source.preparing}
                  disabled={saving}
                  onPress={() => void source.shoot("library", free)}
                />
                <Button
                  variant="secondary"
                  label="Tomar foto"
                  disabled={source.preparing || saving}
                  onPress={() => void source.shoot("camera")}
                />
              </View>
            ) : null}
            {source.problem ? <Text className="font-text text-body text-ink">{source.message}</Text> : null}
            {source.problem === "blocked" ? <Button variant="secondary" {...openSettings} /> : null}
          </Section>
        </View>

        <Input
          label="Nombre de tu perrito (opcional)"
          value={name}
          onChangeText={setName}
          maxLength={DOG_NAME_MAX}
        />

        <View onLayout={(event) => (tops.current.place = event.nativeEvent.layout.y)}>
          <Section title="¿Dónde se perdió?" error={errors.place} errorRef={placeError}>
            <PlaceField
              place={place}
              onChoose={setPlace}
              location={location}
              explanation={textos.permisoUbicacionPerdido}
            />
          </Section>
        </View>

        <View onLayout={(event) => (tops.current.date = event.nativeEvent.layout.y)}>
          <Section title="¿Cuándo lo viste por última vez?" error={errors.date} errorRef={dateError}>
            <View accessibilityRole="radiogroup" accessibilityLabel="Cuándo" className="flex-row flex-wrap gap-2">
              {[...DAYS, ["other", "Otra fecha"] as const].map(([value, label]) => (
                <Chip
                  key={value}
                  role="radio"
                  label={label}
                  selected={when === value}
                  onPress={() => {
                    setWhen(value);
                    setRetimed(true);
                  }}
                />
              ))}
            </View>
            {when === "other" ? (
              <Input
                ref={dayField}
                label="Fecha"
                value={day}
                onChangeText={(text) => {
                  setDay(maskDay(text));
                  setRetimed(true);
                }}
                keyboardType="number-pad"
                // Escrita, sin selector: sirve igual en los dos sistemas y con lector de pantalla.
                help={chosenDay ? longDate(chosenDay) : textos.fechaAyuda}
                error={dayError}
              />
            ) : null}
          </Section>
        </View>

        <Section title="Cómo es (opcional)">
          <TraitChips
            size={size}
            onSize={setSize}
            colors={colors}
            onColors={setColors}
            hasCollar={hasCollar}
            onCollar={setHasCollar}
          />
          <View accessibilityRole="radiogroup" accessibilityLabel="Sexo" className="flex-row flex-wrap gap-2">
            {(["male", "female"] as const).map((option) => (
              <Chip
                key={option}
                role="radio"
                label={sexNames[option]}
                selected={sex === option}
                onPress={() => setSex(sex === option ? null : option)}
              />
            ))}
          </View>
        </Section>

        <Input
          label="Señas (opcional)"
          help={textos.senasAyuda}
          value={description}
          onChangeText={setDescription}
          maxLength={DESCRIPTION_MAX}
          multiline
          style={{ minHeight: 112, textAlignVertical: "top" }}
        />
        <Input
          label="Pregunta para verificar (opcional)"
          help={textos.preguntaAyuda}
          value={question}
          onChangeText={setQuestion}
          maxLength={QUESTION_MAX}
          multiline
          style={{ textAlignVertical: "top" }}
        />
      </ScrollView>

      <View className="gap-2 px-screen pt-2" style={{ paddingBottom: insets.bottom + space[3] }}>
        {saveProblem ? <Text className="font-text-semibold text-body text-ink">{saveProblem}</Text> : null}
        {source.preparing ? (
          <Text className="text-center font-text text-meta text-ink-2">{textos.preparandoFotos}</Text>
        ) : null}
        <Button
          label={textos.publicarPerdido}
          disabled={source.preparing}
          loading={saving}
          onPress={() => void publish()}
        />
      </View>
      {confirm}
    </KeyboardAvoidingView>
  );
}

function longDate(iso: string) {
  const text = new Date(iso).toLocaleDateString("es-BO", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return text.charAt(0).toUpperCase() + text.slice(1);
}
