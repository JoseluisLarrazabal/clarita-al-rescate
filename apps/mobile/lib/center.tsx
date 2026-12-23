import AsyncStorage from "@react-native-async-storage/async-storage";
import { followPosition, roundCoord, ZONES, type Zone } from "@clarita/shared";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

/** Desde dónde se busca. `zone` null = la ubicación del teléfono. */
export type Center = { lat: number; lng: number; zone: Zone | null };

// Solo se guarda la zona elegida: la ubicación del teléfono no se escribe en disco.
const KEY = "clarita.zona";

const fromZone = (zone: Zone): Center => ({ lat: zone.lat, lng: zone.lng, zone });

type Value = {
  /** undefined mientras se lee la zona guardada; null si nunca se eligió. */
  center: Center | null | undefined;
  chooseZone: (zone: Zone) => void;
  setDevicePosition: (coords: { latitude: number; longitude: number }) => void;
  /** Posición releída sola: solo vale si se sigue usando la del teléfono. */
  followDevice: (coords: { latitude: number; longitude: number }) => void;
};

const CenterContext = createContext<Value | null>(null);

export function CenterProvider({ children }: { children: ReactNode }) {
  const [center, setCenter] = useState<Center | null>();

  useEffect(() => {
    // Lo que la persona elija antes de que termine la lectura gana.
    const restore = (id: string | null) => {
      const zone = ZONES.find((candidate) => candidate.id === id);
      setCenter((current) => (current === undefined ? (zone ? fromZone(zone) : null) : current));
    };
    AsyncStorage.getItem(KEY).then(restore, () => restore(null));
  }, []);

  // Si el almacenamiento falla, la elección vale para esta vez.
  const actions = useMemo(
    () => ({
      chooseZone: (zone: Zone) => {
        setCenter(fromZone(zone));
        AsyncStorage.setItem(KEY, zone.id).catch(() => {});
      },
      setDevicePosition: ({ latitude, longitude }: { latitude: number; longitude: number }) => {
        setCenter({ lat: roundCoord(latitude), lng: roundCoord(longitude), zone: null });
        AsyncStorage.removeItem(KEY).catch(() => {});
      },
      followDevice: (coords: { latitude: number; longitude: number }) =>
        setCenter((current) => followPosition(current, coords)),
    }),
    [],
  );

  return <CenterContext value={{ center, ...actions }}>{children}</CenterContext>;
}

export function useCenter() {
  const value = useContext(CenterContext);
  if (!value) throw new Error("Falta CenterProvider");
  return value;
}
