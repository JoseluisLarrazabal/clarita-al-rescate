import { latestOnly } from "@clarita/shared";
import { onlineManager } from "@tanstack/react-query";
import * as Location from "expo-location";
import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";

export type LocateProblem = "denied" | "blocked" | "off" | "failed";

const TIMEOUT_MS = 15_000;

// Para buscar alcanza una posición de hace un rato y gruesa.
const ROUGH: Location.LocationLastKnownOptions = { maxAge: 2 * 60_000, requiredAccuracy: 500 };
/** Para publicar: se guarda como el punto donde se vio al perro y no se puede retocar. */
export const EXACT: Location.LocationLastKnownOptions = { maxAge: 15_000, requiredAccuracy: 50 };

async function locate(recent: Location.LocationLastKnownOptions): Promise<Location.LocationObjectCoords | LocateProblem> {
  let permission = await Location.getForegroundPermissionsAsync();
  if (!permission.granted && permission.canAskAgain) permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) return permission.canAskAgain ? "denied" : "blocked";
  if (!(await Location.hasServicesEnabledAsync())) return "off";
  return readPosition(recent);
}

// Para releer sin molestar: sin permiso o con la ubicación apagada no hace nada.
async function locateQuietly() {
  const permission = await Location.getForegroundPermissionsAsync();
  if (!permission.granted || !(await Location.hasServicesEnabledAsync())) return null;
  return readPosition(ROUGH);
}

async function readPosition(recent: Location.LocationLastKnownOptions): Promise<Location.LocationObjectCoords> {
  // Una posición reciente sirve y evita esperar al GPS.
  const last = await Location.getLastKnownPositionAsync(recent);
  if (last) return last.coords;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const position = await Promise.race([
      // High enciende el GPS: con Balanced, un teléfono sin ubicación por red no responde nunca.
      // Sin el cuadro de Android que pide activar la ubicación precisa: aparecería solo al releer.
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High, mayShowUserSettingsDialog: false }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS);
      }),
    ]);
    return position.coords;
  } finally {
    clearTimeout(timer);
  }
}

/** La ubicación se pide solo al llamar a `run`, nunca al abrir la pantalla. */
export function useLocate(onFound: (coords: Location.LocationObjectCoords) => void, recent = ROUGH) {
  const [locating, setLocating] = useState(false);
  const [problem, setProblem] = useState<LocateProblem | null>(null);

  // Cancelar (elegir una zona) descarta lo que llegue después: el GPS tarda y no puede pisar una
  // elección posterior.
  const [requests] = useState(latestOnly);

  async function run() {
    const isLatest = requests.start();
    setLocating(true);
    setProblem(null);
    const result = await locate(recent).catch(() => "failed" as const);
    if (!isLatest()) return false;
    setLocating(false);
    if (typeof result === "string") setProblem(result);
    else onFound(result);
    return typeof result !== "string";
  }

  function reset() {
    requests.cancel();
    setLocating(false);
    setProblem(null);
  }

  return { locating, problem, run, reset };
}

/**
 * Con `following`, devuelve cómo releer la posición y además la relee al volver la app al frente.
 * Nunca pide permiso ni informa fallos: si no se puede, queda la anterior.
 */
export function useFollowDevice(following: boolean, onPosition: (coords: Location.LocationObjectCoords) => void) {
  const refresh = useCallback(() => {
    // Sin señal, mover el centro cambiaría la lista cargada por una que no se puede pedir.
    if (!following || !onlineManager.isOnline()) return;
    locateQuietly().then(
      (coords) => coords && onPosition(coords),
      () => {},
    );
  }, [following, onPosition]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  return refresh;
}
