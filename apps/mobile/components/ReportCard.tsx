import { formatDistance, formatTimeAgo, type Database } from "@clarita/shared";
import { color, elevation, radius, size, status, statusForKind } from "@clarita/shared/tokens";
import { Image } from "expo-image";
import { Dog } from "lucide-react-native";
import { useEffect, useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { StatusBadge } from "./StatusBadge";

type Row = Database["public"]["Functions"]["search_reports"]["Returns"][number];

type Props = {
  // El generador de tipos marca todo como no nulo, pero un aviso puede no tener nombre.
  report: Pick<Row, "id" | "kind" | "seen_at" | "distance_m"> & { name: string | null };
  /** URL de la foto derivada (bucket público "photos"); null si el aviso no tiene. */
  photoUrl: string | null;
  onPress: () => void;
};

const card = "flex-row gap-3 rounded-card bg-surface p-3";
const photoStyle = { width: size.photo, height: size.photo, borderRadius: radius.photo };

export function ReportCard({ report, photoUrl, onPress }: Props) {
  // expo-image no reintenta solo la misma URL: si falló, se le pide en el siguiente render
  // (lista refrescada). En un ref, para que el fallo no provoque otro render y entre en bucle.
  const image = useRef<Image>(null);
  const failed = useRef(false);
  useEffect(() => {
    if (!failed.current) return;
    failed.current = false;
    void image.current?.reloadAsync();
  });
  const name = report.name?.trim() || "Sin nombre";
  const badge = statusForKind[report.kind];
  const distance = formatDistance(report.distance_m);
  const seen = formatTimeAgo(report.seen_at);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${status[badge].label}, ${distance}, ${seen}`}
      onPress={onPress}
      className={`${card} active:scale-pressed active:bg-selected`}
      style={{ boxShadow: elevation.card }}
    >
      {/* La foto va encima del marcador: mientras no cargue, se ve el marcador. */}
      <View className="items-center justify-center overflow-hidden bg-selected" style={photoStyle}>
        <Dog color={color["ink-2"]} size={40} strokeWidth={2} />
        {photoUrl ? (
          <Image
            ref={image}
            source={photoUrl}
            recyclingKey={report.id}
            contentFit="cover"
            onError={() => {
              failed.current = true;
            }}
            onLoad={() => {
              failed.current = false;
            }}
            style={StyleSheet.absoluteFill}
          />
        ) : null}
      </View>
      <View className="flex-1 justify-center gap-1">
        <View className="flex-row flex-wrap items-center justify-between gap-2">
          <Text className="shrink font-display text-card text-ink">{name}</Text>
          <StatusBadge name={badge} />
        </View>
        <Text className="font-text-semibold text-body text-ink-2">
          {distance} · {seen}
        </Text>
      </View>
    </Pressable>
  );
}

// Misma forma que la tarjeta, sin animación: nada se mueve sin razón.
export function ReportCardSkeleton() {
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Cargando aviso"
      accessibilityState={{ busy: true }}
      className={card}
      style={{ boxShadow: elevation.card }}
    >
      <View className="bg-line/20" style={photoStyle} />
      <View className="flex-1 justify-center gap-2">
        <View className="h-5 w-3/5 rounded-badge bg-line/20" />
        <View className="h-4 w-4/5 rounded-badge bg-line/20" />
      </View>
    </View>
  );
}
