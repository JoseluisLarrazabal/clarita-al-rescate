// Lectura pública de avisos: esquemas de las respuestas de search_reports y get_report
// (supabase/migrations/20261223120000_storage_v1.sql) y la lógica pura que usan las pantallas.
import { z } from "zod";

import { dogColor, dogSex, dogSize, reportKind, type ReportKind } from "./enums";
import { formatDistance } from "./format";
import { cleanText, otherText } from "./text";
import { status, statusForKind } from "./tokens";
import { distanceMeters, ofZone } from "./zones";

const fields = {
  id: z.uuid(),
  kind: reportKind,
  // Nombre, señas, raza y pregunta los escribió otra persona.
  name: otherText,
  description: otherText,
  // Centro de la celda pública, nunca el punto exacto.
  lat: z.number(),
  lng: z.number(),
  seen_at: z.iso.datetime({ offset: true }),
  // Vienen de un left join: sin fila de atributos, todos son null (también sex y colors).
  size: dogSize.nullable(),
  sex: dogSex.nullable(),
  // Un color que esta versión de la app no conoce se descarta: no impide ver el aviso.
  colors: z
    .array(dogColor.nullable().catch(null))
    .transform((list) => list.filter((color) => color !== null))
    .nullable(),
  has_collar: z.boolean().nullable(),
  breed_guess: otherText,
};

export const reportSummary = z.object({ ...fields, photo_path: z.string().nullable(), distance_m: z.number() });
export const reportDetail = z.object({
  ...fields,
  photo_paths: z.array(z.string()),
  // Si hay pregunta no se vuelve null aunque quede vacía: la base exige la respuesta igual.
  verification_question: z.string().transform(cleanText).nullable(),
});
export type ReportSummary = z.infer<typeof reportSummary>;
export type ReportDetail = z.infer<typeof reportDetail>;

/** Una fila mala no tumba la lista. `received` son las filas que llegaron: con eso se pagina. */
export function parseRows<T>(row: z.ZodType<T>, data: unknown): { rows: T[]; received: number } {
  const items = z.array(z.unknown()).parse(data);
  const rows = items.flatMap((item) => {
    const result = row.safeParse(item);
    if (result.success) return [result.data];
    // Solo los nombres de los campos: el aviso no va al registro.
    const failed = new Set(result.error.issues.map((issue) => issue.path.join(".") || "(fila)"));
    console.warn(`Aviso descartado por campos inválidos: ${[...failed].join(", ")}`);
    return [];
  });
  // Si no sirve ninguna, cambió el contrato: un error es más honesto que "no hay avisos".
  if (items.length && !rows.length) z.array(row).parse(items);
  return { rows, received: items.length };
}

export const RADII_M = [1000, 3000, 5000, 10000] as const;
export const DAYS = [1, 7, 30] as const;
export type Filters = {
  /** Vacío = todos. */
  kinds: ReportKind[];
  radiusM: (typeof RADII_M)[number];
  /** Vistos en los últimos N días; sin valor, cualquier fecha. */
  days?: (typeof DAYS)[number];
};
export const DEFAULT_FILTERS: Filters = { kinds: [], radiusM: 3000 };

export const PAGE_SIZE = 20;
// Tope de `skip` en la base.
const MAX_SKIP = 1000;

// 3 decimales, unos 110 m: el servidor no necesita más.
export const roundCoord = (value: number) => Math.round(value * 1000) / 1000;

const HOUR_MS = 3_600_000;

export function searchArgs(
  center: { lat: number; lng: number },
  { kinds, radiusM, days }: Filters,
  skip: number,
  now = Date.now(),
) {
  return {
    center_lat: roundCoord(center.lat),
    center_lng: roundCoord(center.lng),
    radius_m: radiusM,
    ...(kinds.length ? { kinds: [...kinds].sort() } : {}),
    // A la hora en punto: es parte de la clave de caché y con la hora exacta cambiaría en cada render.
    ...(days ? { seen_since: new Date(Math.floor(now / HOUR_MS) * HOUR_MS - days * 24 * HOUR_MS).toISOString() } : {}),
    max: PAGE_SIZE,
    skip,
  };
}

export function nextSkip(lastPageLength: number, pagesLoaded: number): number | undefined {
  const skip = pagesLoaded * PAGE_SIZE;
  return lastPageLength === PAGE_SIZE && skip <= MAX_SKIP ? skip : undefined;
}

// Menos que esto no cambia los resultados y evita recargar por el ruido del GPS.
const MOVED_M = 200;

/** Posición releída sola: no pisa una zona elegida mientras tanto. */
export function followPosition<C extends { lat: number; lng: number; zone: unknown }>(
  current: C | null | undefined,
  { latitude, longitude }: { latitude: number; longitude: number },
) {
  if (!current || current.zone !== null) return current;
  const next = { ...current, lat: roundCoord(latitude), lng: roundCoord(longitude) };
  return distanceMeters(current, next) < MOVED_M ? current : next;
}

/** Solo vale el último pedido: `start` invalida los anteriores y `cancel`, todos. */
export function latestOnly() {
  let latest = 0;
  return {
    start() {
      const mine = ++latest;
      return () => mine === latest;
    },
    cancel() {
      latest++;
    },
  };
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

export const daysLabel = (days: Filters["days"]) =>
  !days ? "Cualquier fecha" : days === 1 ? "Últimas 24\u00a0h" : `Últimos ${days}\u00a0días`;

export function filterSummary({ kinds, radiusM, days }: Filters) {
  const which = kinds.length ? kinds.map((kind) => status[statusForKind[kind]].label).join(", ") : "Todos";
  return `${radiusM / 1000}\u00a0km · ${which}${days ? ` · ${daysLabel(days)}` : ""}`;
}

// "Estados del aviso" de docs/brand.md.
export const kindExplanation: Record<ReportKind, string> = {
  lost: "Su familia lo está buscando.",
  sighted: "Alguien lo vio en la calle.",
  sheltered: "Está a salvo y buscan a su familia.",
  community: "Vive en el barrio y los vecinos lo cuidan. No está perdido.",
};

export const sizeNames = { small: "Pequeño", medium: "Mediano", large: "Grande" };
export const sexNames = { male: "Macho", female: "Hembra" };
export const colorNames = {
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
    ["Tamaño", report.size && sizeNames[report.size]],
    ["Color", colors.charAt(0).toUpperCase() + colors.slice(1)],
    ["Sexo", report.sex && report.sex !== "unknown" ? sexNames[report.sex] : null],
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
