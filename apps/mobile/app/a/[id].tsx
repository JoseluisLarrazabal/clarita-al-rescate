import {
  distanceMeters,
  distancePhrase,
  dogTraits,
  formatTimeAgo,
  kindExplanation,
  viewState,
  zoneLabel,
  type ReportDetail,
} from "@clarita/shared";
import { color, elevation, space, statusForKind } from "@clarita/shared/tokens";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ArrowLeft, Clock, FileClock, MapPin, TriangleAlert, WifiOff } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { z } from "zod";

import { AntiScam } from "../../components/AntiScam";
import { EmptyState } from "../../components/EmptyState";
import { Gallery } from "../../components/Gallery";
import { IconButton } from "../../components/IconButton";
import { Notice } from "../../components/Notice";
import { ReportNotFound } from "../../components/ReportNotFound";
import { StatusBadge } from "../../components/StatusBadge";
import { useAnnounce } from "../../components/useAnnounce";
import { useContact } from "../../components/useContact";
import { useCenter } from "../../lib/center";
import { refetchStaleContacts } from "../../lib/contact";
import { useOnline } from "../../lib/query";
import { useReport } from "../../lib/reports";
import { photoUrl, supabase } from "../../lib/supabase";
import { textos } from "../../lib/textos";

// El id llega de un enlace externo: nada lo usa sin pasar por aquí.
const Params = z.object({ id: z.uuid() });

export default function ReportRoute() {
  const params = Params.safeParse(useLocalSearchParams());

  if (params.success) return <Report id={params.data.id} />;
  return (
    <WithBack>
      <ReportNotFound />
    </WithBack>
  );
}

function Report({ id }: { id: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const online = useOnline();
  const query = useReport(id);
  const [pulled, setPulled] = useState(false);
  const report = query.data;
  const contact = useContact(report);

  const banner = !report ? null : !online ? textos.sinSenalAvisoConDatos : query.isError ? textos.sinActualizar : null;
  useAnnounce(banner);

  const state = !supabase
    ? "unconfigured"
    : viewState({
        hasData: report !== undefined,
        isEmpty: report === null,
        isError: query.isError,
        isPaused: query.fetchStatus === "paused",
      });
  const toList = { label: "Volver a Cerca", onPress: () => router.dismissTo("/") };

  if (state !== "content" || !report) {
    return (
      <WithBack>
        {state === "loading" ? (
          <Skeleton />
        ) : state === "offline" ? (
          <EmptyState icon={WifiOff} message={textos.sinSenalAviso} announce />
        ) : state === "error" ? (
          <EmptyState
            icon={TriangleAlert}
            message={textos.fallaAviso}
            action={{ label: textos.reintentar, onPress: () => void query.refetch() }}
            secondaryAction={toList}
            announce
          />
        ) : state === "empty" ? (
          <EmptyState icon={FileClock} message={textos.yaNoEsta} action={toList} announce />
        ) : (
          <EmptyState icon={TriangleAlert} message={__DEV__ ? textos.sinConfigurar : textos.fallaAviso} />
        )}
      </WithBack>
    );
  }

  return (
    <View className="flex-1 bg-bg" style={{ paddingTop: insets.top }}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: contact.action ? space[4] : insets.bottom + space[6] }}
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
        <View>
          {/* Antes de la galería: se lee primero. */}
          <Back top={space[3]} overPhoto />
          <Gallery
            urls={report.photo_paths.map(photoUrl).filter((url) => url !== null)}
            name={report.name?.trim() || "Sin nombre"}
            version={query.dataUpdatedAt}
          />
        </View>
        {banner ? (
          <View className="px-screen pt-3">
            <Notice
              message={banner}
              onRetry={banner === textos.sinActualizar ? () => void query.refetch() : undefined}
              retrying={query.isFetching}
            />
          </View>
        ) : null}
        <Body report={report} />
        {contact.note ? <View className="px-screen pt-4">{contact.note}</View> : null}
      </ScrollView>
      {contact.action ? (
        <View className="gap-2 px-screen pt-2" style={{ paddingBottom: insets.bottom + space[3] }}>
          {contact.action}
        </View>
      ) : null}
    </View>
  );
}

function Body({ report }: { report: ReportDetail }) {
  const { center } = useCenter();
  const distance = center ? `, ${distancePhrase(distanceMeters(center, report), center.zone?.name ?? null)}` : "";
  const zone = zoneLabel(report);
  const traits = dogTraits(report);
  const description = report.description?.trim();

  return (
    <View className="gap-4 px-screen pt-4">
      <View className="gap-2">
        <View className="flex-row flex-wrap items-center justify-between gap-3">
          <Text accessibilityRole="header" className="shrink font-display-extra text-name text-ink">
            {report.name?.trim() || "Sin nombre"}
          </Text>
          <StatusBadge name={statusForKind[report.kind]} />
        </View>
        <Text className="font-text text-body text-ink-2">{kindExplanation[report.kind]}</Text>
      </View>

      <View className="gap-2">
        <View className="flex-row items-start gap-2">
          <Clock color={color.primary} size={20} strokeWidth={2} />
          <Text className="flex-1 font-text-bold text-body text-ink">
            Visto {formatTimeAgo(report.seen_at)}
            {distance}
          </Text>
        </View>
        <View className="flex-row items-start gap-2">
          <MapPin color={color.primary} size={20} strokeWidth={2} />
          <View className="flex-1">
            {zone ? <Text className="font-text-semibold text-body text-ink">Zona aproximada: {zone}</Text> : null}
            <Text className="font-text text-meta text-ink-2">{textos.zonaAproximada}</Text>
          </View>
        </View>
      </View>

      {traits.length || description ? (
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
        </View>
      ) : null}

      {report.kind === "community" ? null : <AntiScam />}
    </View>
  );
}

// Android ordena la lectura por geometría, no por el árbol: sobre la foto, la caja de "Volver" arranca
// en la misma esquina que la galería y es 1 punto más alta, así que va primero. `zIndex` la dibuja encima.
function Back({ top, overPhoto }: { top: number; overPhoto?: boolean }) {
  const router = useRouter();

  return (
    <View
      collapsable={false}
      pointerEvents="box-none"
      className={`absolute left-0 pl-4 ${overPhoto ? "z-10" : ""}`}
      style={overPhoto ? { top: 0, bottom: -1, paddingTop: top, alignItems: "flex-start" } : { top }}
    >
      <IconButton
        icon={ArrowLeft}
        label="Volver"
        onPress={() => (router.canGoBack() ? router.back() : router.dismissTo("/"))}
      />
    </View>
  );
}

// La ruta no tiene barra de navegación: los estados sin foto también necesitan cómo volver.
function WithBack({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();

  return (
    <View className="flex-1 bg-bg" style={{ paddingTop: insets.top }}>
      <View className="h-cta" />
      {children}
      <Back top={insets.top + space[1]} />
    </View>
  );
}

function Skeleton() {
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Cargando aviso"
      accessibilityState={{ busy: true }}
      className="gap-4 px-screen"
    >
      <View className="h-[250px] rounded-card bg-line/20" />
      <View className="h-6 w-3/5 rounded-badge bg-line/20" />
      <View className="h-4 w-4/5 rounded-badge bg-line/20" />
      <View className="h-4 w-2/3 rounded-badge bg-line/20" />
    </View>
  );
}
