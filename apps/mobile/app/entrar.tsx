import { space } from "@clarita/shared/tokens";
import { Stack, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { AccessibilityInfo, Keyboard, KeyboardAvoidingView, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "../components/Button";
import { ConfirmSheet } from "../components/ConfirmSheet";
import { Input } from "../components/Input";
import { OutboxCard } from "../components/OutboxCard";
import { useAnnounce } from "../components/useAnnounce";
import {
  email as emailSchema,
  forgetRequest,
  pendingRequest,
  problemOf,
  requestCode,
  resendCode,
  signInCode,
  useAccount,
  verifyCode,
  type CodeRequest,
  type Problem,
} from "../lib/account";
import { useOutbox } from "../lib/outbox";
import { problemaCuenta, textos } from "../lib/textos";

const RESEND_MS = 60_000;

export default function Entrar() {
  const router = useRouter();
  const account = useAccount();
  // undefined: todavía se lee si había un código esperando.
  const [request, setRequest] = useState<CodeRequest | null>();

  useEffect(() => {
    void pendingRequest().then(setRequest);
  }, []);

  // Con cuenta (recién verificada, o ya la tenía) se vuelve adonde estaba.
  const signedIn = account.status === "account";
  useEffect(() => {
    if (!signedIn) return;
    void forgetRequest();
    AccessibilityInfo.announceForAccessibility(textos.entraste);
    if (router.canGoBack()) router.back();
    else router.replace("/mis-avisos");
  }, [signedIn, router]);

  return (
    <>
      <Stack.Screen options={{ title: textos.entrar }} />
      {request === undefined || signedIn ? null : <Steps request={request} onRequest={setRequest} />}
    </>
  );
}

function Steps({ request, onRequest }: { request: CodeRequest | null; onRequest: (next: CodeRequest | null) => void }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const { item } = useOutbox();

  const [address, setAddress] = useState(request?.email ?? "");
  const [code, setCode] = useState("");
  // Qué salió mal y si es del campo o de la pantalla.
  const [problem, setProblem] = useState<{ text: string; field: boolean } | null>(null);
  // El correo ya es de otro usuario: se pregunta antes de cambiar.
  const [taken, setTaken] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [working, setWorking] = useState<"main" | "resend" | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const busy = useRef(false);
  const field = useRef<ComponentRef<typeof TextInput>>(null);

  const left = request ? Math.max(0, Math.ceil((request.sentAt + RESEND_MS - now) / 1000)) : 0;
  const waiting = left > 0;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [waiting]);

  useAnnounce(request ? textos.codigoEnviado(request.email) : null);
  useAnnounce(request && !waiting ? textos.yaPuedesReenviar : null);
  useAnnounce(problem && !problem.field ? problem.text : null);

  function sent(next: CodeRequest) {
    setNow(Date.now());
    setCode("");
    onRequest(next);
  }

  function fail(found: Problem) {
    // Los que se arreglan corrigiendo lo escrito van junto al campo.
    const inField = found === "codigo" || found === "correo";
    setProblem({ text: problemaCuenta[found], field: inField });
    if (inField) field.current?.focus();
  }

  async function run(which: "main" | "resend", work: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setWorking(which);
    setProblem(null);
    setBlocked(false);
    try {
      await work();
    } catch (error) {
      fail(problemOf(error));
    } finally {
      busy.current = false;
      setWorking(null);
    }
  }

  // Cambiar de usuario con un aviso en cola lo publicaría con otra identidad.
  function offer(to: string) {
    if (item) return setBlocked(true);
    Keyboard.dismiss();
    setTaken(to);
  }

  const send = () =>
    void run("main", async () => {
      const parsed = emailSchema.safeParse(address);
      if (!parsed.success) return fail("correo");
      const result = await requestCode(parsed.data);
      if (result === "exists") return offer(parsed.data);
      sent(result);
    });

  const verify = () =>
    void run("main", async () => {
      if (code.length !== 6) {
        setProblem({ text: textos.codigoIncompleto, field: true });
        return field.current?.focus();
      }
      const result = await verifyCode(request!, code);
      if (result === "pending") setBlocked(true);
      if (result === "changed") {
        onRequest(null);
        setProblem({ text: textos.identidadCambio, field: false });
      }
    });

  const resend = () =>
    void run("resend", async () => {
      const result = await resendCode(request!);
      if (result === "exists") {
        onRequest(null);
        return offer(request!.email);
      }
      sent(result);
    });

  const fieldError = problem?.field ? problem.text : undefined;

  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={headerHeight} className="flex-1 bg-bg">
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="gap-4 px-screen pb-4"
        contentContainerStyle={{ paddingTop: space[2] }}
      >
        {request ? (
          <>
            <Text className="font-text text-body text-ink">{textos.codigoEnviado(request.email)}</Text>
            <Input
              key="code"
              ref={field}
              label="Código"
              value={code}
              // Al pegarlo puede venir con espacios.
              onChangeText={(text) => {
                setCode(text.replace(/\D/g, "").slice(0, 6));
                setProblem(null);
              }}
              error={fieldError}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              returnKeyType="done"
              onSubmitEditing={verify}
              autoFocus
            />
            <Button
              variant="secondary"
              label={textos.reenviarCodigo}
              disabled={waiting || working === "main"}
              loading={working === "resend"}
              onPress={resend}
            />
            {waiting ? <Text className="text-center font-text text-meta text-ink-2">{textos.esperaReenvio(left)}</Text> : null}
            <Button
              variant="tertiary"
              label={textos.cambiarCorreo}
              disabled={working !== null}
              onPress={() => {
                void forgetRequest();
                setProblem(null);
                setBlocked(false);
                onRequest(null);
              }}
            />
          </>
        ) : (
          <>
            <Text className="font-text text-body text-ink">{textos.entrarIntro}</Text>
            <Input
              key="email"
              ref={field}
              label="Correo"
              value={address}
              onChangeText={(text) => {
                setAddress(text);
                setProblem(null);
              }}
              error={fieldError}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              returnKeyType="send"
              onSubmitEditing={send}
            />
          </>
        )}
        {blocked && item ? (
          <>
            <Text className="font-text-semibold text-body text-ink">{textos.pendienteBloquea}</Text>
            <OutboxCard onFix={() => router.navigate("/vi")} />
          </>
        ) : null}
      </ScrollView>

      <View className="gap-2 px-screen pt-2" style={{ paddingBottom: insets.bottom + space[3] }}>
        {problem && !problem.field ? (
          <Text className="font-text-semibold text-body text-ink">{problem.text}</Text>
        ) : null}
        <Button
          label={request ? textos.entrar : textos.enviarCodigo}
          disabled={working === "resend"}
          loading={working === "main"}
          onPress={request ? verify : send}
        />
      </View>

      <ConfirmSheet
        visible={taken !== null}
        title={textos.correoRegistrado}
        message={textos.correoRegistradoDetalle}
        confirmLabel={textos.entrarAEsaCuenta}
        onCancel={() => setTaken(null)}
        onConfirm={() => {
          const to = taken!;
          setTaken(null);
          void run("main", async () => sent(await signInCode(to)));
        }}
      />
    </KeyboardAvoidingView>
  );
}
