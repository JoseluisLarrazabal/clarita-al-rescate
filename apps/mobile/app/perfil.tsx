import { NAME_MAX, whatsappInput } from "@clarita/shared";
import { space } from "@clarita/shared/tokens";
import { Redirect, Stack, useNavigation, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { CloudOff, UserRound } from "lucide-react-native";
import { useRef, useState, type ComponentRef } from "react";
import { AccessibilityInfo, KeyboardAvoidingView, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { Input } from "../components/Input";
import { useAnnounce } from "../components/useAnnounce";
import { problemOf, profileChanges, saveProfile, useAccount, useProfile, type Profile } from "../lib/account";
import { useOnline } from "../lib/query";
import { problemaCuenta, textos } from "../lib/textos";

export default function Perfil() {
  const account = useAccount();
  return (
    <>
      <Stack.Screen options={{ title: "Tu perfil" }} />
      {account.status === "account" ? (
        <Loader userId={account.id} />
      ) : account.status === "guest" || account.status === "closed" || account.status === "suspended" ? (
        // Sin cuenta aquí solo se llega por un enlace, o al cerrarse la sesión.
        <Redirect href="/mis-avisos" />
      ) : account.status === "offline" ? (
        <EmptyState icon={CloudOff} message={textos.cuentaSinSenal} announce />
      ) : null}
    </>
  );
}

function Loader({ userId }: { userId: string }) {
  const profile = useProfile(userId);
  const online = useOnline();

  if (profile.data) return <Form userId={userId} initial={profile.data} />;
  if (profile.isError) {
    return (
      <EmptyState
        icon={CloudOff}
        message={textos.fallaPerfil}
        action={{ label: textos.reintentar, onPress: () => void profile.refetch(), loading: profile.isFetching }}
        announce
      />
    );
  }
  return <EmptyState icon={UserRound} message={online ? textos.cargandoPerfil : textos.cuentaSinSenal} announce />;
}

function Form({ userId, initial }: { userId: string; initial: Profile }) {
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  // Lo que se mostró al abrir: contra esto se decide qué cambió, aunque la consulta se refresque.
  const [before] = useState(initial);
  const [name, setName] = useState(initial.display_name ?? "");
  const [whatsapp, setWhatsapp] = useState(() => whatsappInput(initial.whatsapp));
  const [badNumber, setBadNumber] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const tried = useRef<Partial<Profile>>({});
  const numberField = useRef<ComponentRef<typeof TextInput>>(null);
  useAnnounce(problem);

  async function save() {
    if (busy.current) return;
    const changes = profileChanges(before, name, whatsapp, tried.current);
    if (changes === null) {
      setBadNumber(true);
      return numberField.current?.focus();
    }
    busy.current = true;
    setSaving(true);
    setProblem(null);
    tried.current = changes;
    try {
      await saveProfile(userId, changes);
      AccessibilityInfo.announceForAccessibility(textos.perfilGuardado);
      // Si ya salió de aquí, "atrás" cerraría otra pantalla.
      if (navigation.isFocused()) return router.back();
    } catch (error) {
      setProblem(problemaCuenta[problemOf(error)]);
    }
    busy.current = false;
    setSaving(false);
  }

  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={headerHeight} className="flex-1 bg-bg">
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="gap-5 px-screen pb-4"
        contentContainerStyle={{ paddingTop: space[2] }}
      >
        <Input
          label="Nombre (opcional)"
          value={name}
          onChangeText={setName}
          maxLength={NAME_MAX}
          autoComplete="name"
          textContentType="name"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => numberField.current?.focus()}
        />
        <View className="gap-2">
          <Input
            ref={numberField}
            label="WhatsApp (opcional)"
            value={whatsapp}
            onChangeText={(text) => {
              setWhatsapp(text);
              setBadNumber(false);
            }}
            help={textos.whatsappAyuda}
            error={badNumber ? textos.whatsappMal : undefined}
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
            returnKeyType="done"
            onSubmitEditing={() => void save()}
          />
          <Text className="font-text text-meta text-ink-2">{textos.quienVeWhatsapp}</Text>
        </View>
      </ScrollView>

      <View className="gap-2 px-screen pt-2" style={{ paddingBottom: insets.bottom + space[3] }}>
        {problem ? <Text className="font-text-semibold text-body text-ink">{problem}</Text> : null}
        <Button label={textos.guardar} loading={saving} onPress={() => void save()} />
      </View>
    </KeyboardAvoidingView>
  );
}
