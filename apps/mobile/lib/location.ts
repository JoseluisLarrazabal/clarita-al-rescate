import * as Location from "expo-location";
import { useRef, useState } from "react";

export type LocateProblem = "denied" | "blocked" | "off" | "failed";

const TIMEOUT_MS = 15_000;

async function locate(): Promise<Location.LocationObjectCoords | LocateProblem> {
  let permission = await Location.getForegroundPermissionsAsync();
  if (!permission.granted && permission.canAskAgain) permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) return permission.canAskAgain ? "denied" : "blocked";
  if (!(await Location.hasServicesEnabledAsync())) return "off";

  // Una posición reciente sirve y evita esperar al GPS.
  const last = await Location.getLastKnownPositionAsync({ maxAge: 2 * 60_000, requiredAccuracy: 500 });
  if (last) return last.coords;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const position = await Promise.race([
      // High enciende el GPS: con Balanced, un teléfono sin ubicación por red no responde nunca.
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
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
export function useLocate(onFound: (coords: Location.LocationObjectCoords) => void) {
  const [locating, setLocating] = useState(false);
  const [problem, setProblem] = useState<LocateProblem | null>(null);

  // Cancelar (elegir una zona, cerrar la hoja) descarta lo que llegue después: el GPS tarda y
  // no puede pisar una elección posterior.
  const request = useRef(0);

  async function run() {
    const mine = ++request.current;
    setLocating(true);
    setProblem(null);
    const result = await locate().catch(() => "failed" as const);
    if (mine !== request.current) return false;
    setLocating(false);
    if (typeof result === "string") setProblem(result);
    else onFound(result);
    return typeof result !== "string";
  }

  function reset() {
    request.current++;
    setLocating(false);
    setProblem(null);
  }

  return { locating, problem, run, reset };
}
