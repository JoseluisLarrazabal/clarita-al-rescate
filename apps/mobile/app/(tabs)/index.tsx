import { DEFAULT_FILTERS, filterSummary, RADII_M, viewState, zoneLabel, type ReportSummary } from "@clarita/shared";
import { color, space } from "@clarita/shared/tokens";
import { useRouter } from "expo-router";
import {
  ChevronDown,
  CloudOff,
  Dog,
  MapPin,
  SlidersHorizontal,
  TriangleAlert,
  WifiOff,
  type LucideIcon,
} from "lucide-react-native";
import { useState } from "react";
import { FlatList, Linking, Pressable, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "../../components/Button";
import { EmptyState, StateMessage } from "../../components/EmptyState";
import { FilterSheet } from "../../components/FilterSheet";
import { ReportCard, ReportCardSkeleton } from "../../components/ReportCard";
import { useAnnounce } from "../../components/useAnnounce";
import { ZoneSheet } from "../../components/ZoneSheet";
import { useCenter } from "../../lib/center";
import { useLocate } from "../../lib/location";
import { useOnline } from "../../lib/query";
import { useNearbyReports } from "../../lib/reports";
import { photoUrl, supabase } from "../../lib/supabase";
import { problemaUbicacion, propuesta, textos } from "../../lib/textos";

export default function Cerca() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { center, chooseZone, setDevicePosition } = useCenter();
  const location = useLocate(setDevicePosition);
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [sheet, setSheet] = useState<"zone" | "filters" | null>(null);
  const [pulled, setPulled] = useState(false);
  const online = useOnline();
  const query = useNearbyReports(center ?? null, filters);
  const reports = query.data ?? [];

  const banner =
    query.data === undefined
      ? null
      : !online
        ? propuesta.sinSenalConDatos
        : query.isError && !query.isFetchNextPageError
          ? propuesta.sinActualizar
          : null;
  useAnnounce(banner);

  if (!supabase) {
    return (
      <EmptyState title="Cerca" icon={TriangleAlert} message={__DEV__ ? propuesta.sinConfigurar : textos.fallaCarga} />
    );
  }

  const zoneSheet = (
    <ZoneSheet
      visible={sheet === "zone"}
      onClose={() => {
        setSheet(null);
        location.reset();
      }}
      selected={center?.zone?.id ?? null}
      onChoose={(zone) => {
        location.reset();
        chooseZone(zone);
        setSheet(null);
      }}
      location={location}
      onUseLocation={() => void location.run().then((found) => found && setSheet(null))}
    />
  );

  if (center === null) {
    return (
      <>
        <EmptyState
          title="Cerca"
          icon={MapPin}
          message={location.problem ? problemaUbicacion[location.problem] : textos.permisoUbicacion}
          announce={!!location.problem && sheet !== "zone"}
          action={
            location.problem === "blocked"
              ? {
                  label: "Abrir ajustes",
                  onPress: () => {
                    location.reset();
                    void Linking.openSettings();
                  },
                }
              : { label: "Usar mi ubicación", loading: location.locating, onPress: () => void location.run() }
          }
          secondaryAction={{ label: "Elegir zona", onPress: () => setSheet("zone") }}
        />
        {zoneSheet}
      </>
    );
  }

  const state = viewState({
    hasData: query.data !== undefined,
    isEmpty: reports.length === 0,
    isError: query.isError,
    isPaused: query.fetchStatus === "paused",
  });
  const place = center?.zone ? `${center.zone.name} y alrededores` : "Tu ubicación";
  const wider = RADII_M.find((radiusM) => radiusM > filters.radiusM);
  const retry = { label: propuesta.reintentar, onPress: () => void query.refetch() };

  return (
    <View className="flex-1 bg-bg" style={{ paddingTop: insets.top }}>
      <FlatList
        data={reports}
        // Al refrescar, las tarjetas se vuelven a pintar y piden de nuevo las fotos que fallaron.
        extraData={query.dataUpdatedAt}
        keyExtractor={(report: ReportSummary) => report.id}
        renderItem={({ item }) => (
          <ReportCard
            report={item}
            photoUrl={item.photo_path ? photoUrl(item.photo_path) : null}
            zone={zoneLabel(item)}
            onPress={() => router.push({ pathname: "/a/[id]", params: { id: item.id } })}
          />
        )}
        contentContainerClassName="grow gap-3 px-screen pb-6"
        contentContainerStyle={{ paddingTop: space[4] }}
        refreshControl={
          <RefreshControl
            // Solo mientras se pide: sin señal la consulta queda en pausa y no gira para siempre.
            refreshing={pulled && query.isFetching}
            onRefresh={() => {
              setPulled(true);
              void query.refetch().finally(() => setPulled(false));
            }}
            colors={[color.primary]}
            tintColor={color.primary}
          />
        }
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (query.hasNextPage && !query.isFetching && !query.isError) void query.fetchNextPage();
        }}
        ListHeaderComponent={
          <View className="gap-3">
            <Text accessibilityRole="header" className="font-display text-title text-ink">
              Cerca
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {center ? <Picker name="Zona" icon={MapPin} label={place} onPress={() => setSheet("zone")} /> : null}
              <Picker
                name="Filtros"
                icon={SlidersHorizontal}
                label={filterSummary(filters)}
                onPress={() => setSheet("filters")}
              />
            </View>
            {banner ? (
              <View className="flex-row items-center gap-3 rounded-photo border-2 border-line bg-surface px-4 py-3">
                <CloudOff color={color.ink} size={24} strokeWidth={2} />
                <Text className="flex-1 font-text-semibold text-body text-ink">{banner}</Text>
              </View>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          state === "loading" || center === undefined ? (
            <View className="gap-3">
              <ReportCardSkeleton />
              <ReportCardSkeleton />
              <ReportCardSkeleton />
            </View>
          ) : state === "offline" ? (
            <StateMessage icon={WifiOff} message={propuesta.sinSenal} announce />
          ) : state === "error" ? (
            <StateMessage icon={TriangleAlert} message={textos.fallaCarga} action={retry} announce />
          ) : (
            <StateMessage
              icon={Dog}
              message={textos.cercaVacio}
              action={
                wider ? { label: "Ampliar la zona", onPress: () => setFilters({ ...filters, radiusM: wider }) } : undefined
              }
            />
          )
        }
        ListFooterComponent={
          query.isFetchingNextPage ? (
            <ReportCardSkeleton />
          ) : query.isFetchNextPageError ? (
            <View className="gap-3">
              <Text className="text-center font-text text-body text-ink-2">{textos.fallaCarga}</Text>
              <Button variant="secondary" label={propuesta.reintentar} onPress={() => void query.fetchNextPage()} />
            </View>
          ) : undefined
        }
      />
      {zoneSheet}
      <FilterSheet
        visible={sheet === "filters"}
        onClose={() => setSheet(null)}
        filters={filters}
        onChange={setFilters}
      />
    </View>
  );
}

type PickerProps = { name: string; icon: LucideIcon; label: string; onPress: () => void };

// Píldora que abre una hoja: muestra lo elegido.
function Picker({ name, icon: Icon, label, onPress }: PickerProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}: ${label}`}
      onPress={onPress}
      className="min-h-touch max-w-full flex-row items-center gap-2 rounded-pill border-2 border-line bg-surface px-4 py-2 active:scale-pressed active:bg-selected"
    >
      <Icon color={color.primary} size={20} strokeWidth={2} />
      <Text className="shrink font-text-semibold text-body text-ink">{label}</Text>
      <ChevronDown color={color.ink} size={20} strokeWidth={2} />
    </Pressable>
  );
}
