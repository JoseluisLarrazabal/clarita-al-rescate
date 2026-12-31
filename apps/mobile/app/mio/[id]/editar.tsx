import {
  DESCRIPTION_MAX,
  DOG_NAME_MAX,
  editChanges,
  editOf,
  mineProblem,
  NOTE_MAX,
  QUESTION_MAX,
  type MyReport,
  type ReportEdit,
} from "@clarita/shared";
import { space } from "@clarita/shared/tokens";
import { Stack, useNavigation, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { EyeOff } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, KeyboardAvoidingView, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "../../../components/Button";
import { EmptyState } from "../../../components/EmptyState";
import { Input } from "../../../components/Input";
import { OwnReport } from "../../../components/OwnReport";
import { Section, SexChips, TraitChips, useLeaveGuard } from "../../../components/ReportForm";
import { useAnnounce } from "../../../components/useAnnounce";
import { editExit, saveEdit } from "../../../lib/mine";
import { fraseAviso, problemaAviso, textos } from "../../../lib/textos";

export default function EditarAviso() {
  return (
    <>
      <Stack.Screen options={{ title: textos.editarAviso }} />
      <OwnReport>
        {(report) =>
          report.hidden_at ? (
            <EmptyState icon={EyeOff} message={fraseAviso(report, "hidden")} announce />
          ) : (
            <Form key={report.id} report={report} />
          )
        }
      </OwnReport>
    </>
  );
}

function Form({ report }: { report: MyReport }) {
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  // Lo que se mostró al abrir: contra esto se decide qué cambió, aunque la consulta se refresque.
  const [before] = useState(() => editOf(report));
  const [values, setValues] = useState(before);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const busy = useRef(false);
  const [failed, setFailed] = useState(false);
  useAnnounce(problem);

  const set = (patch: Partial<ReportEdit>) => setValues((current) => ({ ...current, ...patch }));
  // Con un guardado en camino tampoco se sabe qué quedó.
  const exit = editExit(before, values, failed || saving);
  const confirm = useLeaveGuard({
    dirty: !saved && exit.dirty,
    title: textos.salirSinCambios,
    message: exit.message,
    onLeave: () => {},
  });

  // En un efecto: la guarda de salida ya tiene que haberse enterado de que se guardó.
  useEffect(() => {
    // Si ya salió de aquí, "atrás" cerraría otra pantalla.
    if (saved && navigation.isFocused()) router.back();
  }, [saved, navigation, router]);

  async function save() {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setProblem(null);
    try {
      await saveEdit(report, editChanges(failed ? null : before, values));
      AccessibilityInfo.announceForAccessibility(textos.cambiosGuardados);
      return setSaved(true);
    } catch (error) {
      setFailed(true);
      setProblem(problemaAviso[mineProblem(error)]);
    }
    busy.current = false;
    setSaving(false);
  }

  const searched = report.kind === "lost" || report.kind === "sheltered";

  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={headerHeight} className="flex-1 bg-bg">
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="gap-5 px-screen pb-4"
        contentContainerStyle={{ paddingTop: space[2] }}
      >
        <Input
          label={report.kind === "lost" ? "Nombre de tu perrito (opcional)" : "Nombre (opcional)"}
          value={values.name}
          onChangeText={(name) => set({ name })}
          maxLength={DOG_NAME_MAX}
        />
        <Section title="Cómo es (opcional)">
          <TraitChips
            size={values.size}
            onSize={(size) => set({ size })}
            colors={values.colors}
            onColors={(colors) => set({ colors })}
            hasCollar={values.hasCollar}
            onCollar={(hasCollar) => set({ hasCollar })}
          />
          <SexChips sex={values.sex} onSex={(sex) => set({ sex })} />
        </Section>
        <Input
          label={searched ? "Señas (opcional)" : "Nota (opcional)"}
          help={textos.senasAyuda}
          value={values.description}
          onChangeText={(description) => set({ description })}
          maxLength={report.kind === "sighted" ? NOTE_MAX : DESCRIPTION_MAX}
          multiline
          style={{ minHeight: 112, textAlignVertical: "top" }}
        />
        {searched ? (
          <Input
            label="Pregunta para verificar (opcional)"
            help={textos.preguntaAyuda}
            value={values.question}
            onChangeText={(question) => set({ question })}
            maxLength={QUESTION_MAX}
            multiline
            style={{ textAlignVertical: "top" }}
          />
        ) : null}
      </ScrollView>

      <View className="gap-2 px-screen pt-2" style={{ paddingBottom: insets.bottom + space[3] }}>
        {problem ? <Text className="font-text-semibold text-body text-ink">{problem}</Text> : null}
        <Button label={textos.guardar} loading={saving} onPress={() => void save()} />
      </View>
      {confirm}
    </KeyboardAvoidingView>
  );
}
