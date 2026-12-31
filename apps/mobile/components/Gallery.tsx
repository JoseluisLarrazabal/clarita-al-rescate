import { color } from "@clarita/shared/tokens";
import { Dog } from "lucide-react-native";
import { useState } from "react";
import { FlatList, useWindowDimensions, View } from "react-native";

import { RetryImage } from "./RetryImage";

type Props = {
  urls: string[];
  name: string;
  /** Cambia al refrescar: así una foto que falló se vuelve a pedir. */
  version: number;
  /** Qué dice el lector de pantalla si no hay ninguna. */
  emptyLabel?: string;
};

export function Gallery({ urls, name, version, emptyLabel = `${name}, sin foto` }: Props) {
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);

  if (!urls.length) {
    return (
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={emptyLabel}
        className="h-[160px] items-center justify-center rounded-b-bar bg-selected"
      >
        <Dog color={color["ink-2"]} size={64} strokeWidth={2} />
      </View>
    );
  }

  return (
    <View className="overflow-hidden rounded-b-bar bg-selected">
      <FlatList
        horizontal
        pagingEnabled
        data={urls}
        extraData={version}
        keyExtractor={(url) => url}
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={(event) => setIndex(Math.round(event.nativeEvent.contentOffset.x / width))}
        renderItem={({ item, index: position }) => (
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel={`Foto ${position + 1} de ${urls.length} de ${name}`}
            className="h-[250px] items-center justify-center"
            style={{ width }}
          >
            <Dog color={color["ink-2"]} size={64} strokeWidth={2} />
            <RetryImage url={item} recyclingKey={item} />
          </View>
        )}
      />
      {urls.length > 1 ? (
        <View aria-hidden pointerEvents="none" className="absolute inset-x-0 bottom-3 items-center">
          {/* Fondo propio: los puntos se ven sobre cualquier foto. */}
          <View className="flex-row gap-2 rounded-pill bg-surface px-3 py-2">
            {urls.map((url, dot) => (
              <View key={url} className={`h-2 rounded-pill ${dot === index ? "w-6 bg-ink" : "w-2 bg-line"}`} />
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}
