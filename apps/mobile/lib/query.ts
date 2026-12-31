import { focusManager, onlineManager, QueryClient } from "@tanstack/react-query";
import * as Network from "expo-network";
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { z } from "zod";

/** `status` 0 = no hubo respuesta (sin red o tiempo agotado). */
export class RequestError extends Error {
  // Sin "parameter property": `node --test` solo quita tipos.
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

// Sin señal las consultas quedan en pausa y siguen solas al volver.
onlineManager.setEventListener((setOnline) => {
  const update = (state: Network.NetworkState) => setOnline(state.isConnected !== false);
  Network.getNetworkStateAsync().then(update, () => {});
  const subscription = Network.addNetworkStateListener(update);
  return () => subscription.remove();
});

AppState.addEventListener("change", (state) => focusManager.setFocused(state === "active"));

export const useOnline = () =>
  useSyncExternalStore(
    (listener) => onlineManager.subscribe(listener),
    () => onlineManager.isOnline(),
  );

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      // Repetir solo ayuda si no hubo respuesta o falló el servidor.
      retry: (count, error) =>
        count < 1 &&
        !(error instanceof z.ZodError) &&
        !(error instanceof RequestError && error.status >= 400 && error.status < 500 && error.status !== 429),
    },
  },
});

/** Tras publicar, editar o borrar: Cerca, el detalle y "Mis avisos" se vuelven a pedir. Espera solo por los propios. */
export function refreshReports() {
  void queryClient.invalidateQueries({ queryKey: ["reports"] });
  return queryClient.invalidateQueries({ queryKey: ["mine"] });
}
