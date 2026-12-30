import { formatDistance, formatTimeAgo, type Database } from "@clarita/shared";
import { color, elevation, radius, size, status, statusForKind } from "@clarita/shared/tokens";
import { Dog } from "lucide-react-native";
import { Pressable, Text, View } from "react-native";

import { RetryImage } from "./RetryImage";
import { StatusBadge } from "./StatusBadge";

type Row = Database["public"]["Functions"]["search_reports"]["Returns"][number];

type Props = {
  // El generador de tipos marca todo como no nulo, pero un aviso puede no tener nombre.
  // Un aviso propio no tiene distancia.
  report: Pick<Row, "id" | "kind" | "seen_at"> & { name: string | null; distance_m?: number };
  /** URL de la foto derivada (bucket público "photos"); null si el aviso no tiene. */
  photoUrl: string | null;
  /** Zona aproximada en palabras, si se puede nombrar. */
  zone?: string | null;
  /** Reunido: la insignia deja de decir el tipo. */
  reunited?: boolean;
  /** En un aviso propio, la frase de su situación. */
  note?: string;
  /** Algo que espera respuesta: se nota más que la frase. */
  alert?: string;
  onPress: () => void;
};

const card = "flex-row gap-3 rounded-card bg-surface p-3";
const photoStyle = { width: size.photo, height: size.photo, borderRadius: radius.photo };

export function ReportCard({ report, photoUrl, zone, reunited, note, alert, onPress }: Props) {
  const name = report.name?.trim() || "Sin nombre";
  const badge = reunited ? "reunited" : statusForKind[report.kind];
  const distance = report.distance_m === undefined ? null : formatDistance(report.distance_m);
  const seen = formatTimeAgo(report.seen_at);
  const when = distance === null ? `Visto ${seen}` : `${distance} · ${seen}`;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[name, status[badge].label, distance, distance === null ? when : seen, zone, alert, note]
        .filter(Boolean)
        .join(", ")}
      onPress={onPress}
      className={`${card} active:scale-pressed active:bg-selected`}
      style={{ boxShadow: elevation.card }}
    >
      {/* La foto va encima del marcador: mientras no cargue, se ve el marcador. */}
      <View className="items-center justify-center overflow-hidden bg-selected" style={photoStyle}>
        <Dog color={color["ink-2"]} size={40} strokeWidth={2} />
        {photoUrl ? <RetryImage url={photoUrl} recyclingKey={report.id} /> : null}
      </View>
      <View className="flex-1 justify-center gap-1">
        <View className="flex-row flex-wrap items-center justify-between gap-2">
          <Text className="shrink font-display text-card text-ink">{name}</Text>
          <StatusBadge name={badge} />
        </View>
        <Text className="font-text-semibold text-body text-ink-2">{when}</Text>
        {zone ? <Text className="font-text text-meta text-ink-2">{zone.charAt(0).toUpperCase() + zone.slice(1)}</Text> : null}
        {alert ? <Text className="font-text-bold text-body text-primary">{alert}</Text> : null}
        {note ? <Text className="font-text text-meta text-ink">{note}</Text> : null}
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
