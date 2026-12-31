import { Image, type ImageProps } from "expo-image";
import { useEffect, useRef } from "react";
import { StyleSheet } from "react-native";

/** Foto que llena a su contenedor; el marcador que haya debajo se ve mientras no cargue. */
type Props = { url: string; recyclingKey: ImageProps["recyclingKey"]; contentFit?: ImageProps["contentFit"] };

export function RetryImage({ url, recyclingKey, contentFit = "cover" }: Props) {
  // expo-image no reintenta solo la misma URL: si falló, se le pide en el siguiente render
  // (lista refrescada). En un ref, para que el fallo no provoque otro render y entre en bucle.
  const image = useRef<Image>(null);
  const failed = useRef(false);
  useEffect(() => {
    if (!failed.current) return;
    failed.current = false;
    void image.current?.reloadAsync();
  });

  return (
    <Image
      ref={image}
      source={url}
      recyclingKey={recyclingKey}
      contentFit={contentFit}
      onError={() => {
        failed.current = true;
      }}
      onLoad={() => {
        failed.current = false;
      }}
      style={StyleSheet.absoluteFill}
    />
  );
}
