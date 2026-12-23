import { DAYS, daysLabel, RADII_M, reportKind, type Filters } from "@clarita/shared";
import { status, statusForKind } from "@clarita/shared/tokens";
import { Text, View } from "react-native";

import { Chip } from "./Chip";
import { Sheet } from "./Sheet";

type Props = { visible: boolean; onClose: () => void; filters: Filters; onChange: (filters: Filters) => void };

// Se aplica al tocar, sin botón de confirmar.
export function FilterSheet({ visible, onClose, filters, onChange }: Props) {
  const toggle = (kind: Filters["kinds"][number]) =>
    onChange({
      ...filters,
      kinds: filters.kinds.includes(kind) ? filters.kinds.filter((other) => other !== kind) : [...filters.kinds, kind],
    });

  return (
    <Sheet visible={visible} onClose={onClose} title="Filtros">
      <Text className="font-text-semibold text-body text-ink">Estado</Text>
      <View className="flex-row flex-wrap gap-2">
        <Chip
          role="checkbox"
          label="Todos"
          selected={!filters.kinds.length}
          onPress={() => onChange({ ...filters, kinds: [] })}
        />
        {reportKind.options.map((kind) => (
          <Chip
            key={kind}
            role="checkbox"
            label={status[statusForKind[kind]].label}
            selected={filters.kinds.includes(kind)}
            onPress={() => toggle(kind)}
          />
        ))}
      </View>
      <Text className="font-text-semibold text-body text-ink">Visto</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="Visto" className="flex-row flex-wrap gap-2">
        {[undefined, ...DAYS].map((days) => (
          <Chip
            key={days ?? 0}
            role="radio"
            label={daysLabel(days)}
            selected={filters.days === days}
            onPress={() => onChange({ ...filters, days })}
          />
        ))}
      </View>
      <Text className="font-text-semibold text-body text-ink">Radio</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="Radio" className="flex-row flex-wrap gap-2 pb-2">
        {RADII_M.map((radiusM) => (
          <Chip
            key={radiusM}
            role="radio"
            label={`${radiusM / 1000}\u00a0km`}
            selected={filters.radiusM === radiusM}
            onPress={() => onChange({ ...filters, radiusM })}
          />
        ))}
      </View>
    </Sheet>
  );
}
