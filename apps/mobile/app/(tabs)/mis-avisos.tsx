import { hasMatches, publicPaths, situation, viewState, type MyReport } from "@clarita/shared";
import { color, elevation, space } from "@clarita/shared/tokens";
import { useFocusEffect, useRouter } from "expo-router";
import { ClipboardList, CloudOff, TriangleAlert, WifiOff } from "lucide-react-native";
import { useCallback, useState, type ReactNode } from "react";
import { FlatList, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "../../components/Button";
import { ConfirmSheet } from "../../components/ConfirmSheet";
import { EmptyState, StateMessage } from "../../components/EmptyState";
import { Notice } from "../../components/Notice";
import { GuestSheet, OutboxCard } from "../../components/OutboxCard";
import { ReportCard, ReportCardSkeleton } from "../../components/ReportCard";
import { SentRequests } from "../../components/SentRequests";
import { useAnnounce } from "../../components/useAnnounce";
import { problemOf, signOut, useAccount, useProfile } from "../../lib/account";
import { pullContacts, refetchStaleContacts, useContacts, useMatches } from "../../lib/contact";
import { refetchStaleMine, useMyReports } from "../../lib/mine";
import { useOutbox } from "../../lib/outbox";
import { useOnline } from "../../lib/query";
import { useRequireAccount } from "../../lib/requireAccount";
import { photoUrl } from "../../lib/supabase";
import { fraseAviso, problemaCuenta, textos } from "../../lib/textos";

const TITLE = "Mis avisos";

export default function MisAvisos() {
  const account = useAccount();
  const requireAccount = useRequireAccount();
  const router = useRouter();
  const { item } = useOutbox();

  if (account.status === "account") return <Cuenta userId={account.id} email={account.email} />;
  if (account.status === "closed") return <Cerrada onEnter={requireAccount} />;
  if (account.status === "suspended") return <Suspendida />;
  if (account.status === "offline") {
    return <EmptyState title={TITLE} icon={CloudOff} message={textos.cuentaSinSenal} announce />;
  }
  // Con un perdido esperando, la tarjeta ya ofrece "Entrar": no se repite ni se invita a cargar otro.
  const invite = account.status === "guest" && !(item?.kind === "lost" && !item.discarding);
  const empty = (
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
  // Con sesión anónima: lo publicado sin cuenta en este teléfono también es de la persona.
  if (account.status === "guest" && account.id) {
    return <SinCuenta userId={account.id} invite={invite} onEnter={requireAccount} empty={empty} />;
  }
  return empty;
}

type SinCuentaProps = { userId: string; invite: boolean; onEnter: () => void; empty: ReactNode };

function SinCuenta({ userId, invite, onEnter, empty }: SinCuentaProps) {
  const query = useMyReports(userId);
  if (query.data?.length === 0) return empty;
  return (
    <Lista
      query={query}
      userId={userId}
      lost={invite}
      header={
        <>
          <OutboxCard />
          {invite ? (
            <View className="gap-3 rounded-card bg-surface p-4" style={{ boxShadow: elevation.card }}>
              <Text className="font-text text-body text-ink">{textos.invitaEntrar}</Text>
              <Button variant="secondary" label={textos.entrarConCorreo} onPress={onEnter} />
            </View>
          ) : null}
        </>
      }
    />
  );
}

type ListaProps = {
  query: ReturnType<typeof useMyReports>;
  userId: string;
  /** Con cuenta puede haber solicitudes de contacto. */
  account?: boolean;
  header: ReactNode;
  footer?: ReactNode;
  /** El botón "Perdí a mi perrito", fijo bajo la lista. */
  lost: boolean;
};

function Lista({ query, userId, account, header, footer, lost }: ListaProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const online = useOnline();
  const [pulled, setPulled] = useState(false);
  const contacts = useContacts(account ? userId : undefined);
  const reports = query.data ?? [];
  const banner =
    query.data === undefined ? null : !online ? textos.sinSenalConDatos : query.isError ? textos.sinActualizar : null;
  useAnnounce(banner);
  // Al volver a la pestaña: un aviso que esperaba ya puede verse.
  useFocusEffect(
    useCallback(() => {
      refetchStaleMine();
      refetchStaleContacts();
    }, []),
  );

  const state = viewState({
    hasData: query.data !== undefined,
    isEmpty: reports.length === 0,
    isError: query.isError,
    isPaused: query.fetchStatus === "paused",
  });
  const retry = { label: textos.reintentar, onPress: () => void query.refetch() };

  return (
    // El margen va fuera de la lista: al desplazar, nada pasa por debajo de la barra de estado.
    <View className="flex-1 bg-bg" style={{ paddingTop: insets.top }}>
      <FlatList
        data={reports}
        // Al refrescar cambian las frases y se vuelven a pedir las fotos que fallaron.
        extraData={`${query.dataUpdatedAt} ${contacts.dataUpdatedAt}`}
        keyExtractor={(report: MyReport) => report.id}
        renderItem={({ item }) => (
          <OwnCard
            report={item}
            userId={userId}
            now={query.dataUpdatedAt}
            pending={
              contacts.data?.received.filter((r) => r.report_id === item.id && r.status === "pending").length ?? 0
            }
          />
        )}
        contentContainerClassName="grow gap-3 px-screen pb-6"
        contentContainerStyle={{ paddingTop: space[4] }}
        refreshControl={
          <RefreshControl
            refreshing={pulled && query.isFetching}
            onRefresh={() => {
              setPulled(true);
              pullContacts();
              void query.refetch().finally(() => setPulled(false));
            }}
            colors={[color.primary]}
            tintColor={color.primary}
          />
        }
        ListHeaderComponent={
          <View className="gap-3">
            <Text accessibilityRole="header" className="font-display text-title text-ink">
              {TITLE}
            </Text>
            {header}
            <Text accessibilityRole="header" className="font-display text-card text-ink">
              {textos.tusAvisos}
            </Text>
            {banner ? (
              <Notice
                message={banner}
                onRetry={banner === textos.sinActualizar ? retry.onPress : undefined}
                retrying={query.isFetching}
              />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          state === "loading" ? (
            <ReportCardSkeleton />
          ) : state === "offline" ? (
            <StateMessage icon={WifiOff} message={textos.sinSenal} announce />
          ) : state === "error" ? (
            <StateMessage icon={TriangleAlert} message={textos.fallaCarga} action={retry} quiet announce />
          ) : (
            <StateMessage icon={ClipboardList} message={textos.misAvisosVacio} />
          )
        }
        ListFooterComponent={footer ? <View className="gap-3">{footer}</View> : undefined}
      />
      {lost ? (
        <View className="bg-bg px-screen pb-1 pt-3">
          <Button label={textos.perdi} onPress={() => router.navigate("/perdi")} />
        </View>
      ) : null}
    </View>
  );
}

type OwnCardProps = { report: MyReport; userId: string; now: number; pending: number };

// Los parecidos piden una llamada por perdido activo: casi siempre es uno, y sin notificaciones esta
// lista es donde la persona se entera.
function OwnCard({ report, userId, now, pending }: OwnCardProps) {
  const router = useRouter();
  const state = situation(report, now);
  const matches = useMatches(userId, report.id, hasMatches(report.kind, state)).data?.length;
  const cover = publicPaths(report)[0];
  return (
    <ReportCard
      report={report}
      photoUrl={cover ? photoUrl(cover) : null}
      reunited={report.status === "reunited"}
      alert={
        // Con el aviso cerrado u oculto no hay nada que responder.
        pending && report.status === "active" && !report.hidden_at ? textos.sinResponder(pending) : undefined
      }
      note={[fraseAviso(report, state), matches ? textos.cuantosParecidos(matches) : null].filter(Boolean).join(" ")}
      onPress={() => router.navigate({ pathname: "/mio/[id]", params: { id: report.id } })}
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

// Sin reintentos ni sesión sin cuenta: la suspensión se explica y solo queda salir.
function Suspendida() {
  const { item } = useOutbox();
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const pending = blocked && item ? textos.pendienteBloquea : null;
  useAnnounce(problem ?? pending);

  async function leave() {
    setAsking(false);
    setProblem(null);
    setLeaving(true);
    try {
      setBlocked((await signOut()) === "pending");
    } catch (error) {
      setProblem(problemaCuenta[problemOf(error)]);
    }
    setLeaving(false);
  }

  return (
    <>
      <EmptyState
        title={TITLE}
        icon={ClipboardList}
        header={item ? <OutboxCard /> : undefined}
        message={[textos.cuentaSuspendida, problem ?? pending].filter(Boolean).join("\n\n")}
        action={{ label: textos.cerrarSesion, onPress: () => setAsking(true), loading: leaving }}
        announce
      />
      <ConfirmSheet
        visible={asking}
        title={textos.cerrarSesionTitulo}
        message={textos.salirSuspendidaDetalle}
        confirmLabel={textos.cerrarSesion}
        onCancel={() => setAsking(false)}
        onConfirm={() => void leave()}
      />
    </>
  );
}

function Cuenta({ userId, email }: { userId: string; email: string }) {
  const router = useRouter();
  const online = useOnline();
  const query = useMyReports(userId);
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
    <Lista
      query={query}
      userId={userId}
      account
      lost
      header={
        <>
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
        </>
      }
      footer={
        <>
          <SentRequests userId={userId} />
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
        </>
      }
    />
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
