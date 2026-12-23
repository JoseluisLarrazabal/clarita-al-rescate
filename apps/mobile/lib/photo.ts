import { File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";

const MAX_SIDE = 1600;

/** null si la persona cerró la cámara o la galería sin elegir. El permiso de cámara se pide antes. */
export async function pickPhoto(from: "camera" | "library"): Promise<string | null> {
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1 };
  const result =
    from === "camera"
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  const source = result.assets?.[0]?.uri;
  if (!source) return null;

  try {
    // Se vuelve a codificar desde los píxeles: el archivo que sale no lleva EXIF ni GPS.
    const image = await ImageManipulator.manipulate(source, { maxWidth: MAX_SIDE, maxHeight: MAX_SIDE }).renderAsync();
    return (await image.saveAsync({ compress: 0.8, format: SaveFormat.JPEG })).uri;
  } finally {
    // La copia del selector todavía tiene el EXIF: se borra también si el procesado falla.
    discardTemp(source);
  }
}

/** Borra una copia temporal (la del selector todavía tiene el EXIF). Solo dentro de la caché de la app. */
export function discardTemp(uri: string) {
  if (!uri.startsWith(Paths.cache.uri)) return;
  try {
    new File(uri).delete();
  } catch {
    // Ya no está: la caché la vacía el sistema.
  }
}
