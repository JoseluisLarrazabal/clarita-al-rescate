import { Directory, File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";

const MAX_SIDE = 1600;

// Si Android mata la app mientras procesa, quedan originales con GPS en la caché del selector. Al arrancar
// no hay selección en curso, y es síncrono: no puede pisar una que empiece después.
clearPicker();

function clearPicker() {
  try {
    new Directory(Paths.cache, "ImagePicker").delete();
  } catch {
    // No existe todavía.
  }
}

/**
 * Hasta `max` fotos, en el orden que entrega el selector; vacío si se cerró la cámara o la galería sin elegir. El permiso
 * de cámara se pide antes. Lanza si ninguna se pudo usar; `failed`: algunas sí y otras no.
 */
export async function pickPhotos(from: "camera" | "library", max = 1): Promise<{ uris: string[]; failed: boolean }> {
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ["images"],
    quality: 1,
    // orderedSelection es solo de iOS: en Android el orden puede no ser el tocado; la portada se elige en la lista.
    ...(from === "library" && max > 1
      ? { allowsMultipleSelection: true, selectionLimit: max, orderedSelection: true }
      : {}),
  };
  const result = await (
    from === "camera" ? ImagePicker.launchCameraAsync(options) : ImagePicker.launchImageLibraryAsync(options)
  ).catch((error: unknown) => {
    // Si no puede copiar una (p. ej. está solo en la nube), el selector falla entero y deja las que ya copió.
    clearPicker();
    throw error;
  });

  const uris: string[] = [];
  let failure: unknown;
  // De a una: decodificar varias fotos grandes a la vez puede dejar sin memoria a un teléfono chico.
  for (const [index, { uri: source }] of (result.assets ?? []).entries()) {
    try {
      if (index >= max) continue;
      // Se vuelve a codificar desde los píxeles: el archivo que sale no lleva EXIF ni GPS.
      const image = await ImageManipulator.manipulate(source, { maxWidth: MAX_SIDE, maxHeight: MAX_SIDE }).renderAsync();
      uris.push((await image.saveAsync({ compress: 0.8, format: SaveFormat.JPEG })).uri);
    } catch (error) {
      failure = error;
    } finally {
      // La copia del selector todavía tiene el EXIF: se borra también si el procesado falla.
      discardTemp(source);
    }
  }
  if (failure && !uris.length) throw failure;
  return { uris, failed: !!failure };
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
