// Zonas de Cochabamba (Cercado y alrededores) para buscar sin GPS y para nombrar, aproximadamente,
// dónde se vio un perro.
// Coordenadas: OpenStreetMap vía Overpass, 2026-12-23 (© colaboradores de OpenStreetMap, ODbL).
// Es el punto `place` de cada nombre; para Cala Cala, Queru Queru, Temporal, Mayorazgo, Sarco,
// Coña Coña, La Chimba y Valle Hermoso, el de uno de sus barrios. No verificadas en terreno.
export const ZONES = [
  { id: "centro", name: "Centro", lat: -17.3936, lng: -66.1569 },
  { id: "aranjuez", name: "Aranjuez", lat: -17.3712, lng: -66.1469 },
  { id: "cala-cala", name: "Cala Cala", lat: -17.3692, lng: -66.1639 },
  { id: "colcapirhua", name: "Colcapirhua", lat: -17.3885, lng: -66.2408 },
  { id: "cona-cona", name: "Coña Coña", lat: -17.3826, lng: -66.2059 },
  { id: "jaihuayco", name: "Jaihuayco", lat: -17.4144, lng: -66.1658 },
  { id: "la-chimba", name: "La Chimba", lat: -17.4054, lng: -66.1781 },
  { id: "mayorazgo", name: "Mayorazgo", lat: -17.3641, lng: -66.1725 },
  { id: "muyurina", name: "Muyurina", lat: -17.3838, lng: -66.1437 },
  { id: "pacata", name: "Pacata", lat: -17.3734, lng: -66.1238 },
  { id: "queru-queru", name: "Queru Queru", lat: -17.3698, lng: -66.1532 },
  { id: "quillacollo", name: "Quillacollo", lat: -17.3977, lng: -66.2815 },
  { id: "recoleta", name: "Recoleta", lat: -17.3763, lng: -66.1522 },
  { id: "sacaba", name: "Sacaba", lat: -17.4038, lng: -66.0403 },
  { id: "sarco", name: "Sarco", lat: -17.3781, lng: -66.1829 },
  { id: "temporal", name: "Temporal", lat: -17.3617, lng: -66.1639 },
  { id: "tiquipaya", name: "Tiquipaya", lat: -17.3382, lng: -66.2189 },
  { id: "tupuraya", name: "Tupuraya", lat: -17.3727, lng: -66.1405 },
  { id: "valle-hermoso", name: "Valle Hermoso", lat: -17.4362, lng: -66.1224 },
  { id: "vinto", name: "Vinto", lat: -17.3968, lng: -66.3136 },
] as const;

export type Zone = (typeof ZONES)[number];
type Point = { lat: number; lng: number };

/** Haversine. */
export function distanceMeters(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

/** "de Sarco", pero "del Centro". */
export const ofZone = (name: string) => (name === "Centro" ? "del Centro" : `de ${name}`);

// La zona es la del centro más cercano, no un límite de barrio: desde 1 km se dice "cerca de",
// y a más de 5 km no se nombra ninguna.
export function zoneLabel(point: Point): string | null {
  const [nearest] = ZONES.map((zone) => ({ zone, meters: distanceMeters(point, zone) })).sort(
    (a, b) => a.meters - b.meters,
  );
  if (!nearest || nearest.meters > 5000) return null;
  return nearest.meters <= 1000 ? nearest.zone.name : `cerca ${ofZone(nearest.zone.name)}`;
}
