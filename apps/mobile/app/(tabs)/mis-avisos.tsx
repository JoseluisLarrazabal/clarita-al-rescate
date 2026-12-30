import { elevation, space } from "@clarita/shared/tokens";
import { useRouter } from "expo-router";
import { ClipboardList, CloudOff } from "lucide-react-native";
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "../../components/Button";
import { ConfirmSheet } from "../../components/ConfirmSheet";
import { EmptyState, StateMessage } from "../../components/EmptyState";
import { Notice } from "../../components/Notice";
import { GuestSheet, OutboxCard } from "../../components/OutboxCard";
import { useAnnounce } from "../../components/useAnnounce";
import { problemOf, signOut, useAccount, useProfile } from "../../lib/account";
import { useOutbox } from "../../lib/outbox";
import { useOnline } from "../../lib/query";
import { useRequireAccount } from "../../lib/requireAccount";
import { problemaCuenta, textos } from "../../lib/textos";

const TITLE = "Mis avisos";

export default function MisAvisos() {
  const account = useAccount();
  const requireAccount = useRequireAccount();
  const router = useRouter();
  const { item } = useOutbox();

  if (account.status === "account") return <Cuenta userId={account.id} email={account.email} />;
  if (account.status === "closed") return <Cerrada onEnter={requireAccount} />;
  if (account.status === "offline") {
    return <EmptyState title={TITLE} icon={CloudOff} message={textos.cuentaSinSenal} announce />;
  }
  // Con un perdido esperando, la tarjeta ya ofrece "Entrar": no se repite ni se invita a cargar otro.
  const invite = account.status === "guest" && !(item?.kind === "lost" && !item.discarding);
  return (
    <EmptyState
      title={TITLE}
      icon={ClipboardList}
      // Tras "Seguir sin cuenta" el perdido en cola sigue esperando: se ve aquí.
      header={item?.kind === "lost" ? <OutboxCard /> : undefined}
      message={textos.invitaEntrar}
      action={invite ? { label: textos.entrarConCorreo, onPress: requireAccount } : undefined}
      secondaryAction={invite ? { label: textos.perdi, onPress: () => router.navigate("/perdi") } : undefined}
    />
  );
}

function Cerrada({ onEnter }: { onEnter: () => void }) {
  const { item } = useOutbox();
  const [leaving, setLeaving] = useState(false);
  return (
    <>
      <EmptyState
        title={TITLE}
        icon={ClipboardList}
        message={item && !item.discarding ? textos.sesionCerrada : textos.sesionCerradaSinAviso}
        action={{ label: textos.entrarDeNuevo, onPress: onEnter }}
        secondaryAction={{ label: textos.seguirSinCuenta, onPress: () => setLeaving(true) }}
        announce
      />
      <GuestSheet visible={leaving} onClose={() => setLeaving(false)} />
    </>
  );
}

function Cuenta({ userId, email }: { userId: string; email: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const online = useOnline();
  const { item } = useOutbox();
  const profile = useProfile(userId);
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // El bloqueo se quita solo cuando el aviso se envía o se descarta.
  const [blocked, setBlocked] = useState(false);
  useAnnounce(problem);
  useAnnounce(blocked && item ? textos.pendienteBloquea : null);

  async function leave() {
    setAsking(false);
    setProblem(null);
    setLeaving(true);
    try {
      setBlocked((await signOut()) === "pending");
    } catch (error) {
      setProblem(problemaCuenta[problemOf(error)]);
    } finally {
      setLeaving(false);
    }
  }

  return (
    <ScrollView
      className="flex-1 bg-bg"
      // El margen va fuera del contenido: al desplazar, nada pasa por debajo de la barra de estado.
      style={{ marginTop: insets.top }}
      contentContainerClassName="grow gap-4 px-screen"
      contentContainerStyle={{ paddingTop: space[4], paddingBottom: space[6] }}
    >
      <Text accessibilityRole="header" className="font-display text-title text-ink">
        {TITLE}
      </Text>

      <View className="gap-3 rounded-card bg-surface p-4" style={{ boxShadow: elevation.card }}>
        <Dato label="Correo" value={email} />
        {profile.data ? (
          <>
            <Dato label="Nombre" value={profile.data.display_name ?? textos.sinDato} />
            <Dato label="WhatsApp" value={profile.data.whatsapp ?? textos.sinDato} help={textos.quienVeWhatsapp} />
            <Button variant="secondary" label="Editar" onPress={() => router.navigate("/perfil")} />
          </>
        ) : profile.isError ? (
          <Notice message={textos.fallaPerfil} onRetry={() => void profile.refetch()} retrying={profile.isFetching} />
        ) : (
          <Text className="font-text text-body text-ink-2">{online ? textos.cargandoPerfil : textos.cuentaSinSenal}</Text>
        )}
      </View>

      <OutboxCard />
      <StateMessage icon={ClipboardList} message={textos.misAvisosVacio} />
      <Button label={textos.perdi} onPress={() => router.navigate("/perdi")} />

      {blocked && item ? (
        <Text className="font-text-semibold text-body text-ink">{textos.pendienteBloquea}</Text>
      ) : null}
      {problem ? <Text className="font-text-semibold text-body text-ink">{problem}</Text> : null}
      <Button variant="tertiary" label={textos.cerrarSesion} loading={leaving} onPress={() => setAsking(true)} />

      <ConfirmSheet
        visible={asking}
        title={textos.cerrarSesionTitulo}
        message={textos.cerrarSesionDetalle}
        confirmLabel={textos.cerrarSesion}
        onCancel={() => setAsking(false)}
        onConfirm={() => void leave()}
      />
    </ScrollView>
  );
}

/** Etiqueta y valor se leen juntos con el lector de pantalla. */
function Dato({ label, value, help }: { label: string; value: string; help?: string }) {
  return (
    <View accessible className="gap-1">
      <Text className="font-text text-meta text-ink-2">{label}</Text>
      <Text className="font-text-semibold text-body text-ink">{value}</Text>
      {help ? <Text className="font-text text-meta text-ink-2">{help}</Text> : null}
    </View>
  );
}
