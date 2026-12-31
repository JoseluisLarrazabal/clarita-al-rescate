import { radius } from "@clarita/shared/tokens";
import { Image } from "expo-image";
import { useEffect, useRef, type ComponentRef, type RefObject } from "react";
import { AccessibilityInfo, Text, View } from "react-native";

import { discardTemp } from "../lib/photo";
import { textos } from "../lib/textos";
import { Button } from "./Button";
import { focusReader } from "./focusReader";

type Props = {
  photos: string[];
  onChange: (photos: string[]) => void;
  disabled: boolean;
  /** La nueva portada queda arriba del todo: hay que llevarla a la vista o el lector no puede tomarla. */
  onNewCover: () => void;
  /** Adónde va el lector de pantalla si se quita la última foto. */
  emptyFocus: RefObject<ComponentRef<typeof Text> | null>;
};

/** Las fotos en el orden en que se publican. Cambiar la portada y quitar son botones, sin arrastrar. */
export function PhotoList({ photos, onChange, disabled, onNewCover, emptyFocus }: Props) {
  const images = useRef<(ComponentRef<typeof View> | null)[]>([]);
  // A qué foto llevar el lector de pantalla cuando cambie la lista: el botón tocado ya no está ahí.
  const next = useRef<number | null>(null);
  useEffect(() => {
    if (next.current === null) return;
    const target = images.current[next.current] ?? emptyFocus.current;
    next.current = null;
    if (target) return focusReader(target);
  }, [photos, emptyFocus]);

  return photos.map((uri, index) => (
    <View key={uri} className="flex-row gap-3 rounded-card bg-surface p-3">
      {/* El nombre va en un View: expo-image no deja mover el foco del lector a su imagen. */}
      <View
        ref={(node) => {
          images.current[index] = node;
        }}
        accessible
        accessibilityRole="image"
        accessibilityLabel={textos.fotoNumero(index + 1, photos.length)}
      >
        <Image
          source={uri}
          cachePolicy="none"
          contentFit="cover"
          style={{ width: 104, height: 104, borderRadius: radius.photo }}
        />
      </View>
      <View className="flex-1 justify-center gap-2">
        {index === 0 ? (
          // El nombre de la foto ya dice "portada".
          <Text aria-hidden className="text-center font-text-bold text-body text-ink">
            Portada
          </Text>
        ) : (
          <Button
            variant="secondary"
            label="Poner primera"
            accessibilityLabel={`Poner primera la foto ${index + 1}`}
            disabled={disabled}
            onPress={() => {
              next.current = 0;
              onNewCover();
              onChange([uri, ...photos.filter((other) => other !== uri)]);
              AccessibilityInfo.announceForAccessibility(textos.fotoPortada(index + 1));
            }}
          />
        )}
        <Button
          variant="tertiary"
          label="Quitar"
          accessibilityLabel={`Quitar la foto ${index + 1}`}
          disabled={disabled}
          onPress={() => {
            next.current = Math.min(index, photos.length - 2);
            discardTemp(uri);
            onChange(photos.filter((other) => other !== uri));
            AccessibilityInfo.announceForAccessibility(textos.fotoQuitada(photos.length - 1));
          }}
        />
      </View>
    </View>
  ));
}
