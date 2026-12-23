// Lectura pública de avisos: esquemas de las respuestas de search_reports y get_report
// (supabase/migrations/20261223120000_storage_v1.sql) y la lógica pura que usan las pantallas.
import { z } from "zod";

import { dogColor, dogSex, dogSize, reportKind, type ReportKind } from "./enums";
import { formatDistance } from "./format";
import { status, statusForKind } from "./tokens";
import { ofZone } from "./zones";

const fields = {
  id: z.uuid(),
  kind: reportKind,
  name: z.string().nullable(),
  description: z.string().nullable(),
  // Centro de la celda pública, nunca el punto exacto.
  lat: z.number(),
  lng: z.number(),
  seen_at: z.iso.datetime({ offset: true }),
  // Vienen de un left join: sin fila de atributos, todos son null (también sex y colors).
  size: dogSize.nullable(),
  sex: dogSex.nullable(),
  colors: z.array(dogColor).nullable(),
  has_collar: z.boolean().nullable(),
  breed_guess: z.string().nullable(),
};

export const reportSummary = z.object({ ...fields, photo_path: z.string().nullable(), distance_m: z.number() });
export const reportDetail = z.object({ ...fields, photo_paths: z.array(z.string()) });
export type ReportSummary = z.infer<typeof reportSummary>;
export type ReportDetail = z.infer<typeof reportDetail>;

export const RADII_M = [1000, 3000, 5000, 10000] as const;
export type Filters = {
  /** Vacío = todos. */
  kinds: ReportKind[];
  radiusM: (typeof RADII_M)[number];
  /** ISO. La base todavía no lo acepta: otro PR añade `seen_since` a search_reports. */
  seenSince?: string;
};
export const DEFAULT_FILTERS: Filters = { kinds: [], radiusM: 3000 };

export const PAGE_SIZE = 20;
// Tope de `skip` en la base.
const MAX_SKIP = 1000;

// 3 decimales, unos 110 m: el servidor no necesita más.
export const roundCoord = (value: number) => Math.round(value * 1000) / 1000;

export function searchArgs(center: { lat: number; lng: number }, { kinds, radiusM, seenSince }: Filters, skip: number) {
  return {
    center_lat: roundCoord(center.lat),
    center_lng: roundCoord(center.lng),
    radius_m: radiusM,
    ...(kinds.length ? { kinds: [...kinds].sort() } : {}),
    ...(seenSince ? { seen_since: seenSince } : {}),
    max: PAGE_SIZE,
    skip,
  };
}

export function nextSkip(lastPageLength: number, pagesLoaded: number): number | undefined {
  const skip = pagesLoaded * PAGE_SIZE;
  return lastPageLength === PAGE_SIZE && skip <= MAX_SKIP ? skip : undefined;
}

// Con paginación por posición, un aviso nuevo corre los demás y el último de una página se repite.
export function uniqueById<T extends { id: string }>(items: T[]): T[] {
  return [...new Map(items.map((item) => [item.id, item])).values()];
}

// Qué pintar. Lo ya cargado gana: un fallo al refrescar no borra la lista.
export function viewState(query: { hasData: boolean; isEmpty: boolean; isError: boolean; isPaused: boolean }) {
  if (query.hasData) return query.isEmpty ? "empty" : "content";
  if (query.isPaused) return "offline";
  return query.isError ? "error" : "loading";
}

export function filterSummary({ kinds, radiusM }: Filters) {
  const which = kinds.length ? kinds.map((kind) => status[statusForKind[kind]].label).join(", ") : "Todos";
  return `${radiusM / 1000}\u00a0km · ${which}`;
}

// "Estados del aviso" de docs/brand.md.
export const kindExplanation: Record<ReportKind, string> = {
  lost: "Su familia lo está buscando.",
  sighted: "Alguien lo vio en la calle.",
  sheltered: "Está a salvo y buscan a su familia.",
  community: "Vive en el barrio y los vecinos lo cuidan. No está perdido.",
};

const sizes = { small: "Pequeño", medium: "Mediano", large: "Grande" };
const sexes = { male: "Macho", female: "Hembra", unknown: null };
const colorNames = {
  black: "negro",
  white: "blanco",
  brown: "café",
  tan: "café claro",
  gray: "gris",
  cream: "crema",
  reddish: "rojizo",
  brindle: "atigrado",
};

/** Señas conocidas, como pares [etiqueta, valor]; lo que no se sabe no aparece. */
export function dogTraits(report: Pick<ReportDetail, "size" | "sex" | "colors" | "has_collar" | "breed_guess">) {
  const names = (report.colors ?? []).map((color) => colorNames[color]);
  const colors = names.length > 1 ? `${names.slice(0, -1).join(", ")} y ${names.at(-1)}` : (names[0] ?? "");
  const traits: [string, string | null | undefined][] = [
    ["Tamaño", report.size && sizes[report.size]],
    ["Color", colors.charAt(0).toUpperCase() + colors.slice(1)],
    ["Sexo", report.sex && sexes[report.sex]],
    ["Collar", report.has_collar === null ? null : report.has_collar ? "Sí" : "No"],
    ["Raza aproximada", report.breed_guess?.trim()],
  ];
  return traits.filter((trait): trait is [string, string] => Boolean(trait[1]));
}

/** "a 1,2 km", o "a 1,2 km de Sarco" cuando el centro es una zona y no la persona. */
export function distancePhrase(meters: number, zoneName: string | null) {
  const distance = formatDistance(meters);
  const phrase = distance === "muy cerca" ? distance : `a ${distance}`;
  return zoneName ? `${phrase} ${ofZone(zoneName)}` : phrase;
}
