import {
  canReunite,
  dogTraits,
  formatTimeAgo,
  hasMatches,
  mineProblem,
  publicPaths,
  situation,
  type MyReport,
  type Situation,
} from "@clarita/shared";
import { color, elevation, space, statusForKind } from "@clarita/shared/tokens";
import { Stack, useNavigation, useRouter } from "expo-router";
import { CircleCheck, Clock, EyeOff, Info, type LucideIcon } from "lucide-react-native";
import { useRef, useState } from "react";
import { AccessibilityInfo, RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "../../../components/Button";
import { ConfirmSheet } from "../../../components/ConfirmSheet";
import { Gallery } from "../../../components/Gallery";
import { Notice } from "../../../components/Notice";
import { OwnReport } from "../../../components/OwnReport";
import { Requests } from "../../../components/Requests";
import { StatusBadge } from "../../../components/StatusBadge";
import { useAnnounce } from "../../../components/useAnnounce";
import { refetchStaleContacts, useMatches } from "../../../lib/contact";
import { deleteReport, setStatus, type useMyReports } from "../../../lib/mine";
import { useOnline } from "../../../lib/query";
import { photoUrl } from "../../../lib/supabase";
import { fraseAviso, problemaAviso, textos } from "../../../lib/textos";

export default function AvisoPropio() {
  return (
    <>
      <Stack.Screen options={{ title: textos.tuAviso }} />
      <OwnReport>
        {(report, userId, query) => <Detail key={report.id} report={report} userId={userId} query={query} />}
      </OwnReport>
    </>
  );
}

const icons: Partial<Record<Situation, LucideIcon>> = {
  hidden: EyeOff,
  reunited: CircleCheck,
  waiting: Clock,
  waitingDelayed: Clock,
};

type Action = "reunite" | "status" | "delete";
type Props = { report: MyReport; userId: string; query: ReturnType<typeof useMyReports> };

function Detail({ report, userId, query }: Props) {
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const online = useOnline();
  const [asking, setAsking] = useState<"reunite" | "delete" | null>(null);
  const [busy, setBusy] = useState<Action | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pulled, setPulled] = useState(false);
  // Un doble toque llega antes de que el botón se desactive.
  const lock = useRef(false);

  // La hora de la última lectura: la frase corresponde a los datos que se ven.
  const state = situation(report, query.dataUpdatedAt);
  const phrase = fraseAviso(report, state);
  const Icon = icons[state] ?? Info;
  const hidden = state === "hidden";
  const reunite = canReunite(report);
  const comparable = hasMatches(report.kind, state);
  const matches = useMatches(userId, report.id, comparable).data?.length;
  const name = report.name?.trim() || "Sin nombre";
  const urls = publicPaths(report)
    .map(photoUrl)
    .filter((url) => url !== null);
  const traits = report.report_attributes ? dogTraits(report.report_attributes) : [];
  const description = report.description?.trim();
  const banner = !online ? textos.sinSenalAvisoConDatos : query.isError ? textos.sinActualizar : null;
  useAnnounce(banner);
  useAnnounce(problem);

  async function act(action: Action, work: () => Promise<void>, done: string) {
    if (lock.current) return false;
    lock.current = true;
    setBusy(action);
    setProblem(null);
    let ok = false;
    try {
      await work();
      ok = true;
      AccessibilityInfo.announceForAccessibility(done);
    } catch (error) {
      setProblem(problemaAviso[mineProblem(error)]);
    }
    lock.current = false;
    setBusy(null);
    return ok;
  }

  async function remove() {
    const deleted = await act("delete", () => deleteReport(userId, report), textos.borraste);
    // Si ya salió de aquí, no se le cambia la pantalla.
    if (deleted && navigation.isFocused()) router.dismissTo("/mis-avisos");
  }

  return (
    <View className="flex-1 bg-bg">
      <ScrollView
        contentContainerStyle={{ paddingBottom: reunite || problem ? space[4] : insets.bottom + space[6] }}
        refreshControl={
          <RefreshControl
            refreshing={pulled && query.isFetching}
            onRefresh={() => {
              setPulled(true);
              refetchStaleContacts();
              void query.refetch().finally(() => setPulled(false));
            }}
            colors={[color.primary]}
            tintColor={color.primary}
          />
        }
      >
        <Gallery
          urls={urls}
          name={name}
          version={query.dataUpdatedAt}
          // Hay fotos, pero todavía ninguna procesada: "sin foto" no sería cierto.
          emptyLabel={report.report_photos.length ? textos.fotoNoLista(name) : undefined}
        />
        <View className="gap-4 px-screen pt-4">
          {banner ? (
            <Notice
              message={banner}
              onRetry={banner === textos.sinActualizar ? () => void query.refetch() : undefined}
              retrying={query.isFetching}
            />
          ) : null}
          <View className="flex-row flex-wrap items-center justify-between gap-3">
            <Text accessibilityRole="header" className="shrink font-display-extra text-name text-ink">
              {name}
            </Text>
            <StatusBadge name={report.status === "reunited" ? "reunited" : statusForKind[report.kind]} />
          </View>

          <View accessible className="flex-row items-start gap-3 rounded-photo border-2 border-line bg-surface p-4">
            <Icon color={color.ink} size={24} strokeWidth={2} />
            <Text className="flex-1 font-text-semibold text-body text-ink">{phrase}</Text>
          </View>

          <Text className="font-text-bold text-body text-ink">Visto {formatTimeAgo(report.seen_at)}</Text>

          {comparable ? (
            <Button
              variant="secondary"
              label={matches ? `${textos.parecidos} (${matches})` : textos.parecidos}
              onPress={() => router.navigate({ pathname: "/mio/[id]/parecidos", params: { id: report.id } })}
            />
          ) : null}
          {/* Solo a un perdido o a un refugio se le puede pedir contacto. */}
          {report.kind === "lost" || report.kind === "sheltered" ? <Requests report={report} userId={userId} /> : null}

          {traits.length || description || report.verification_question ? (
            <View className="gap-3 rounded-card bg-surface p-4" style={{ boxShadow: elevation.card }}>
              <Text accessibilityRole="header" className="font-display text-card text-ink">
                Señas
              </Text>
              {traits.length ? (
                <View className="flex-row flex-wrap gap-y-3">
                  {traits.map(([label, value]) => (
                    // Cada par es una sola parada del lector de pantalla.
                    <View key={label} accessible className="min-w-[50%] flex-1 pr-3">
                      <Text className="font-text-semibold text-meta text-ink-2">{label}</Text>
                      <Text className="font-text-semibold text-body text-ink">{value}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
              {description ? <Text className="font-text text-body text-ink">{description}</Text> : null}
              {report.verification_question ? (
                <View accessible className="gap-1">
                  <Text className="font-text-semibold text-meta text-ink-2">Pregunta para verificar</Text>
                  <Text className="font-text-semibold text-body text-ink">{report.verification_question}</Text>
                </View>
              ) : null}
            </View>
          ) : null}

          {/* Oculto por moderación: solo lectura. */}
          {hidden ? null : (
            <View className="gap-3">
              <Button
                variant="secondary"
                label={textos.editarAviso}
                disabled={busy !== null}
                onPress={() => router.navigate({ pathname: "/mio/[id]/editar", params: { id: report.id } })}
              />
              {report.status === "active" ? (
                <Button
                  variant="secondary"
                  label={textos.cerrarAviso}
                  loading={busy === "status"}
                  disabled={busy !== null}
                  onPress={() => void act("status", () => setStatus(report.id, "closed"), textos.cerraste)}
                />
              ) : report.status === "closed" ? (
                <Button
                  variant="secondary"
                  label={textos.reabrirAviso}
                  loading={busy === "status"}
                  disabled={busy !== null}
                  onPress={() => void act("status", () => setStatus(report.id, "active"), textos.reabriste)}
                />
              ) : null}
              <Button
                variant="tertiary"
                label={textos.borrarAviso}
                loading={busy === "delete"}
                disabled={busy !== null}
                onPress={() => setAsking("delete")}
              />
            </View>
          )}
        </View>
      </ScrollView>

      {reunite || problem ? (
        <View className="gap-2 px-screen pt-2" style={{ paddingBottom: insets.bottom + space[3] }}>
          {problem ? <Text className="font-text-semibold text-body text-ink">{problem}</Text> : null}
          {reunite ? (
            <Button
              label={textos.marcarReunido}
              loading={busy === "reunite"}
              disabled={busy !== null}
              onPress={() => setAsking("reunite")}
            />
          ) : null}
        </View>
      ) : null}

      <ConfirmSheet
        visible={asking === "reunite"}
        title={textos.reunidoTitulo}
        message={textos.reunidoDetalle}
        confirmLabel={textos.reunidoConfirmar}
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          setAsking(null);
          void act("reunite", () => setStatus(report.id, "reunited"), fraseAviso(report, "reunited"));
        }}
      />
      <ConfirmSheet
        visible={asking === "delete"}
        title={textos.borrarTitulo}
        message={textos.borrarDetalle}
        confirmLabel={textos.borrar}
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          setAsking(null);
          void remove();
        }}
      />
    </View>
  );
}
