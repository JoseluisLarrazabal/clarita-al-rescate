import { radius } from "@clarita/shared/tokens";
import { Image } from "expo-image";
import { AccessibilityInfo, Text, View } from "react-native";

import { discardTemp } from "../lib/photo";
import { textos } from "../lib/textos";
import { Button } from "./Button";

/** Las fotos en el orden en que se publican. Cambiar la portada y quitar son botones, sin arrastrar. */
export function PhotoList({ photos, onChange }: { photos: string[]; onChange: (photos: string[]) => void }) {
  return photos.map((uri, index) => (
    <View key={uri} className="flex-row gap-3 rounded-card bg-surface p-3">
      <Image
        source={uri}
        cachePolicy="none"
        contentFit="cover"
        accessible
        accessibilityLabel={textos.fotoNumero(index + 1, photos.length)}
        style={{ width: 104, height: 104, borderRadius: radius.photo }}
      />
      <View className="flex-1 justify-center gap-2">
        {index === 0 ? (
          // El nombre de la foto ya dice "principal".
          <Text aria-hidden className="text-center font-text-bold text-body text-ink">
            Portada
          </Text>
        ) : (
          <Button
            variant="secondary"
            label="Poner primera"
            accessibilityLabel={`Poner primera la foto ${index + 1}`}
            onPress={() => {
              onChange([uri, ...photos.filter((other) => other !== uri)]);
              AccessibilityInfo.announceForAccessibility(textos.fotoPrincipal(index + 1));
            }}
          />
        )}
        <Button
          variant="tertiary"
          label="Quitar"
          accessibilityLabel={`Quitar la foto ${index + 1}`}
          onPress={() => {
            discardTemp(uri);
            onChange(photos.filter((other) => other !== uri));
            AccessibilityInfo.announceForAccessibility(textos.fotoQuitada(photos.length - 1));
          }}
        />
      </View>
    </View>
  ));
}
