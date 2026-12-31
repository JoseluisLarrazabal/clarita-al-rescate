// "¿Es él?": los candidatos de un perdido propio y la comparación. La app sugiere, la persona decide.
import {
  distancePhrase,
  dogTraits,
  formatTimeAgo,
  hasMatches,
  mineProblem,
  publicPaths,
  similarityLabel,
  situation,
  viewState,
  zoneLabel,
  type MatchCandidate,
  type MyReport,
} from "@clarita/shared";
import { color, space, statusForKind } from "@clarita/shared/tokens";
import { Stack, useNavigation, useRouter } from "expo-router";
import { Dog, FileClock, SearchX, TriangleAlert, WifiOff } from "lucide-react-native";
import { useRef, useState } from "react";
import { AccessibilityInfo, RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "../../../components/Button";
import { EmptyState, StateMessage } from "../../../components/EmptyState";
import { Notice } from "../../../components/Notice";
import { OwnReport } from "../../../components/OwnReport";
import { ReportCard, ReportCardSkeleton } from "../../../components/ReportCard";
import { RetryImage } from "../../../components/RetryImage";
import { Sheet } from "../../../components/Sheet";
import { StatusBadge } from "../../../components/StatusBadge";
import { useAnnounce } from "../../../components/useAnnounce";
import { decideMatch, useMatches } from "../../../lib/contact";
import { useOnline } from "../../../lib/query";
import { photoUrl } from "../../../lib/supabase";
import { problemaAviso, textos } from "../../../lib/textos";

export default function Parecidos() {
  return (
    <>
      <Stack.Screen options={{ title: textos.parecidos }} />
      <OwnReport>
        {(report, userId, query) => (
          <Matches
            key={report.id}
            report={report}
            userId={userId}
            eligible={hasMatches(report.kind, situation(report, query.dataUpdatedAt))}
          />
        )}
      </OwnReport>
    </>
  );
}

// Los "No es" de cada aviso, para poder deshacerlos: report_matches ya no los devuelve.
// shortcut: en memoria, se pierden al cerrar la app; guardarlos en disco si alguien lo pide.
const rejectedByReport = new Map<string, MatchCandidate[]>();

function Matches({ report, userId, eligible }: { report: MyReport; userId: string; eligible: boolean }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const online = useOnline();
  const query = useMatches(userId, report.id, eligible);
  const navigation = useNavigation();
  const [open, setOpen] = useState<string | null>(null);
  // La hoja que está abierta ahora: lo que termina de guardarse no puede usar la de cuando se tocó.
  const shown = useRef<string | null>(null);
  const [rejected, setRejected] = useState(() => rejectedByReport.get(report.id) ?? []);
  const [busy, setBusy] = useState<{ what: "yes" | "no" | "undo"; match?: MatchCandidate } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pulled, setPulled] = useState(false);
  const lock = useRef(false);

  const list = query.data ?? [];
  // Mientras se guarda, la lista ya puede venir sin él: la hoja no se cierra y reabre.
  const current = list.find((match) => match.match_id === open) ?? (busy?.match?.match_id === open ? busy.match : undefined);
  // Si la respuesta se perdió y no se rechazó, sigue en la lista y no hay qué deshacer.
  const undoable = rejected.filter((gone) => !list.some((match) => match.match_id === gone.match_id)).at(-1);
  const banner = !query.data ? null : !online ? textos.sinSenalConDatos : query.isError ? textos.sinActualizar : null;
  useAnnounce(banner);
  useAnnounce(problem);

  function remember(matches: MatchCandidate[]) {
    rejectedByReport.set(report.id, matches);
    setRejected(matches);
  }

  function show(matchId: string | null) {
    shown.current = matchId;
    setOpen(matchId);
  }

  async function decide(match: MatchCandidate, isSame?: boolean) {
    if (lock.current) return;
    lock.current = true;
    const matchId = match.match_id;
    const others = rejected.filter((other) => other.match_id !== matchId);
    setBusy({ what: isSame === undefined ? "undo" : isSame ? "yes" : "no", match });
    setProblem(null);
    const next = list.find((other) => other.match_id !== matchId && other.match_status === "suggested");
    if (isSame === false) remember([...others, match]);
    try {
      const done = await decideMatch({ userId, reportId: report.id }, match, isSame);
      if (isSame === undefined) remember(others);
      // Si cerró la hoja o salió mientras se guardaba, no se reabre nada ni se navega.
      const here = navigation.isFocused() && (isSame === undefined || shown.current === matchId);
      if (!done) {
        if (shown.current === matchId) show(null);
        setProblem(textos.candidatoNoEsta);
      } else if (!here) {
        // Lo guardado ya se ve en la lista.
      } else if (isSame === false) {
        show(next?.match_id ?? null);
        AccessibilityInfo.announceForAccessibility(next ? textos.siguienteParecido : textos.dijisteNoEs);
      } else if (isSame) {
        AccessibilityInfo.announceForAccessibility(textos.dijisteEsEl);
        // En refugio se puede pedir contacto; un avistamiento se queda aquí con la zona y la hora.
        if (match.kind === "sheltered") {
          show(null);
          router.navigate({ pathname: "/a/[id]", params: { id: match.id } });
        }
      } else {
        AccessibilityInfo.announceForAccessibility(textos.deshecho);
      }
    } catch (error) {
      setProblem(problemaAviso[mineProblem(error)]);
    }
    lock.current = false;
    setBusy(null);
  }

  if (!eligible) return <EmptyState icon={FileClock} message={textos.parecidosNoActivo} announce />;

  const state = viewState({
    hasData: query.data !== undefined,
    isEmpty: list.length === 0,
    isError: query.isError,
    isPaused: query.fetchStatus === "paused",
  });
  const undo = undoable ? (
    <View className="gap-2 rounded-photo border-2 border-line bg-surface p-4">
      <Text className="font-text-semibold text-body text-ink">{textos.dijisteNoEs}</Text>
      <Button
        variant="secondary"
        label={textos.deshacer}
        loading={busy?.what === "undo"}
        disabled={busy !== null}
        onPress={() => void decide(undoable)}
      />
    </View>
  ) : null;
  const failure = problem ? <Text className="font-text-semibold text-body text-ink">{problem}</Text> : null;

  return (
    <View className="flex-1 bg-bg">
      <ScrollView
        contentContainerClassName="grow gap-3 px-screen"
        contentContainerStyle={{ paddingTop: space[2], paddingBottom: insets.bottom + space[6] }}
        refreshControl={
          <RefreshControl
            refreshing={pulled && query.isFetching}
            onRefresh={() => {
              setPulled(true);
              void query.refetch().finally(() => setPulled(false));
            }}
            colors={[color.primary]}
            tintColor={color.primary}
          />
        }
      >
        <Text className="font-text-bold text-body text-ink">{textos.appSugiere}</Text>
        {banner ? (
          <Notice
            message={banner}
            onRetry={banner === textos.sinActualizar ? () => void query.refetch() : undefined}
            retrying={query.isFetching}
          />
        ) : null}
        {undo}
        {failure}
        {state === "loading" ? (
          <ReportCardSkeleton />
        ) : state === "offline" ? (
          <StateMessage icon={WifiOff} message={textos.parecidosSinSenal} announce />
        ) : state === "error" ? (
          <StateMessage
            icon={TriangleAlert}
            message={textos.fallaParecidos}
            action={{ label: textos.reintentar, onPress: () => void query.refetch() }}
            announce
          />
        ) : state === "empty" ? (
          <StateMessage icon={SearchX} message={textos.sinParecidos} announce />
        ) : (
          list.map((match) => (
            <ReportCard
              key={match.match_id}
              report={match}
              photoUrl={match.photo_paths[0] ? photoUrl(match.photo_paths[0]) : null}
              zone={zoneLabel(match)}
              note={[similarityLabel[match.similarity], match.match_status === "confirmed" ? textos.dijisteEsEl : null]
                .filter(Boolean)
                .join(". ")}
              onPress={() => {
                setProblem(null);
                show(match.match_id);
              }}
            />
          ))
        )}
      </ScrollView>

      <Sheet visible={!!current} onClose={() => show(null)} title={textos.comparar} scrollKey={current?.match_id}>
        {current ? (
          <>
            <Text className="font-text-bold text-body text-ink">{textos.appSugiere}</Text>
            {undo}
            <Compare report={report} match={current} />
            {failure}
            <Decision
              match={current}
              busy={busy?.what ?? null}
              onDecide={(isSame) => void decide(current, isSame)}
              onOpen={() => {
                show(null);
                router.navigate({ pathname: "/a/[id]", params: { id: current.id } });
              }}
            />
          </>
        ) : null}
      </Sheet>
    </View>
  );
}

function Compare({ report, match }: { report: MyReport; match: MatchCandidate }) {
  const zone = zoneLabel(match);
  const traits = dogTraits(match);
  const description = match.description?.trim();
  return (
    <>
      <View className="flex-row gap-3">
        <Photo path={publicPaths(report)[0]} label={textos.tuPerrito} />
        <Photo path={match.photo_paths[0]} label={textos.elDelAviso} />
      </View>
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <Text className="font-display text-card text-ink">{similarityLabel[match.similarity]}</Text>
        <StatusBadge name={statusForKind[match.kind]} />
      </View>
      <View className="gap-1">
        <Text className="font-text-bold text-body text-ink">
          {textos.vistoLejos(formatTimeAgo(match.seen_at), distancePhrase(match.distance_m, null))}
        </Text>
        {zone ? <Text className="font-text-semibold text-body text-ink">{textos.zonaDe(zone)}</Text> : null}
        <Text className="font-text text-meta text-ink-2">{textos.zonaAproximada}</Text>
      </View>
      {traits.length ? (
        <Text className="font-text text-body text-ink">{traits.map(([label, value]) => `${label}: ${value}`).join(" · ")}</Text>
      ) : null}
      {description ? <Text className="font-text text-body text-ink">{description}</Text> : null}
    </>
  );
}

/** La foto entera, sin recortar: para comparar importa todo el perro. */
function Photo({ path, label }: { path: string | undefined; label: string }) {
  const url = path ? photoUrl(path) : null;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={url ? textos.fotoDe(label) : textos.sinFotoDe(label)}
      className="flex-1 gap-1"
    >
      <View className="items-center justify-center overflow-hidden rounded-photo bg-selected" style={{ aspectRatio: 1 }}>
        <Dog color={color["ink-2"]} size={40} strokeWidth={2} />
        {url ? <RetryImage url={url} recyclingKey={url} contentFit="contain" /> : null}
      </View>
      <Text className="text-center font-text-semibold text-meta text-ink">{label}</Text>
    </View>
  );
}

type DecisionProps = {
  match: MatchCandidate;
  busy: "yes" | "no" | "undo" | null;
  onDecide: (isSame?: boolean) => void;
  onOpen: () => void;
};

function Decision({ match, busy, onDecide, onOpen }: DecisionProps) {
  if (match.match_status === "suggested") {
    return (
      <View className="gap-3">
        <Button label={textos.esEl} loading={busy === "yes"} disabled={busy !== null} onPress={() => onDecide(true)} />
        <Button
          variant="secondary"
          label={textos.noEs}
          loading={busy === "no"}
          disabled={busy !== null}
          onPress={() => onDecide(false)}
        />
        <Button variant="tertiary" label={textos.verAviso} onPress={onOpen} />
      </View>
    );
  }
  const sheltered = match.kind === "sheltered";
  return (
    <View className="gap-3">
      <Text className="font-text-bold text-body text-ink">{textos.dijisteEsEl}</Text>
      {sheltered ? null : (
        <Text className="font-text text-body text-ink">
          {textos.soloAvistamiento} {textos.buscaPorAhi}
        </Text>
      )}
      <Button label={sheltered ? textos.pedirContacto : textos.verAviso} onPress={onOpen} />
      <Button
        variant="secondary"
        label={textos.deshacer}
        loading={busy === "undo"}
        disabled={busy !== null}
        onPress={() => onDecide()}
      />
    </View>
  );
}
