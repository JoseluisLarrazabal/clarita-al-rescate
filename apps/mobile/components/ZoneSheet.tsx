import { ZONES, type Zone } from "@clarita/shared";
import { Linking, Text, View } from "react-native";

import type { useLocate } from "../lib/location";
import { problemaUbicacion, textos } from "../lib/textos";
import { Button } from "./Button";
import { Chip } from "./Chip";
import { Sheet } from "./Sheet";
import { useAnnounce } from "./useAnnounce";

type Props = {
  visible: boolean;
  onClose: () => void;
  selected: Zone["id"] | null;
  onChoose: (zone: Zone) => void;
  location: ReturnType<typeof useLocate>;
  onUseLocation: () => void;
};

export function ZoneSheet({ visible, onClose, selected, onChoose, location, onUseLocation }: Props) {
  const problem = location.problem ? problemaUbicacion[location.problem] : null;
  useAnnounce(visible ? problem : null);

  return (
    <Sheet visible={visible} onClose={onClose} title="Elegir zona">
      <Text className="font-text text-body text-ink-2">{problem ?? textos.permisoUbicacion}</Text>
      {location.problem === "blocked" ? (
        <Button
          variant="secondary"
          label="Abrir ajustes"
          onPress={() => {
            location.reset();
            void Linking.openSettings();
          }}
        />
      ) : (
        <Button variant="secondary" label="Usar mi ubicación" loading={location.locating} onPress={onUseLocation} />
      )}
      <View accessibilityRole="radiogroup" accessibilityLabel="Zona" className="flex-row flex-wrap gap-2 pb-2">
        {ZONES.map((zone) => (
          <Chip
            key={zone.id}
            role="radio"
            label={zone.name}
            selected={selected === zone.id}
            onPress={() => onChoose(zone)}
          />
        ))}
      </View>
    </Sheet>
  );
}
