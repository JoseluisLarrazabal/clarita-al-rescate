import { describe, expect, it, vi } from "vitest";

import {
  DEFAULT_FILTERS,
  distancePhrase,
  dogTraits,
  filterSummary,
  followPosition,
  latestOnly,
  nextSkip,
  parseRows,
  PAGE_SIZE,
  reportDetail,
  reportSummary,
  roundCoord,
  searchArgs,
  uniqueById,
  viewState,
} from "./reports";
import { distanceMeters, ZONES, zoneLabel } from "./zones";

// Fila como la devuelve PostgREST para un aviso sin nombre, sin atributos y sin foto.
const bare = {
  id: "c1a41a00-0000-4000-8000-000000000011",
  kind: "sighted",
  name: null,
  description: null,
  verification_question: null,
  lat: -17.3915,
  lng: -66.1515,
  seen_at: "2026-12-23T06:00:00+00:00",
  published_at: "2026-12-23T06:45:00+00:00",
  size: null,
  sex: null,
  colors: null,
  has_collar: null,
  breed_guess: null,
};

describe("esquemas", () => {
  it("aceptan los nulos reales de la base", () => {
    expect(reportSummary.parse({ ...bare, photo_path: null, distance_m: 0 }).name).toBeNull();
    expect(reportDetail.parse({ ...bare, photo_paths: [] }).photo_paths).toEqual([]);
  });

  it("rechazan una respuesta a la que le falta un dato o trae otro tipo", () => {
    expect(reportSummary.safeParse({ ...bare, photo_path: null }).success).toBe(false);
    expect(reportDetail.safeParse({ ...bare, photo_paths: null }).success).toBe(false);
    expect(reportDetail.safeParse({ ...bare, photo_paths: [], kind: "stolen" }).success).toBe(false);
  });
});

describe("búsqueda", () => {
  it("redondea el centro a 3 decimales", () => {
    expect(roundCoord(-17.393649)).toBe(-17.394);
    expect(roundCoord(-66.1565)).toBe(-66.156);
    expect(searchArgs({ lat: -17.3734999, lng: -66.1597123 }, DEFAULT_FILTERS, 0)).toEqual({
      center_lat: -17.373,
      center_lng: -66.16,
      radius_m: 3000,
      max: PAGE_SIZE,
      skip: 0,
    });
  });

  it("manda estados y fecha solo si se eligieron", () => {
    const args = searchArgs(
      { lat: 0, lng: 0 },
      { kinds: ["sighted", "lost"], radiusM: 1000, days: 7 },
      20,
      Date.parse("2026-12-23T10:41:07Z"),
    );
    // La fecha va a la hora en punto: si no, la clave de caché cambiaría en cada render.
    expect(args).toMatchObject({ kinds: ["lost", "sighted"], seen_since: "2026-12-16T10:00:00.000Z", skip: 20 });
  });

  it("pagina hasta una página incompleta o hasta el tope de skip", () => {
    expect(nextSkip(PAGE_SIZE, 1)).toBe(PAGE_SIZE);
    expect(nextSkip(PAGE_SIZE - 1, 1)).toBeUndefined();
    expect(nextSkip(0, 3)).toBeUndefined();
    expect(nextSkip(PAGE_SIZE, 50)).toBe(1000);
    expect(nextSkip(PAGE_SIZE, 51)).toBeUndefined();
  });

  it("no repite avisos entre páginas y conserva el orden", () => {
    expect(uniqueById([{ id: "a" }, { id: "b" }, { id: "b" }, { id: "c" }]).map((r) => r.id)).toEqual(["a", "b", "c"]);
  });
});

it("elige el estado de pantalla", () => {
  const none = { hasData: false, isEmpty: false, isError: false, isPaused: false };
  expect(viewState(none)).toBe("loading");
  expect(viewState({ ...none, isPaused: true, isError: true })).toBe("offline");
  expect(viewState({ ...none, isError: true })).toBe("error");
  expect(viewState({ ...none, hasData: true, isEmpty: true })).toBe("empty");
  expect(viewState({ ...none, hasData: true, isError: true })).toBe("content");
});

describe("textos", () => {
  it("resume los filtros", () => {
    expect(filterSummary(DEFAULT_FILTERS)).toBe("3\u00a0km · Todos");
    expect(filterSummary({ kinds: ["sheltered", "lost"], radiusM: 10000 })).toBe("10\u00a0km · En refugio, Perdido");
    expect(filterSummary({ kinds: [], radiusM: 3000, days: 1 })).toBe("3\u00a0km · Todos · Últimas 24\u00a0h");
  });

  it("solo muestra las señas que se conocen", () => {
    expect(dogTraits({ size: null, sex: "unknown", colors: [], has_collar: null, breed_guess: " " })).toEqual([]);
    expect(
      dogTraits({ size: "medium", sex: "male", colors: ["brown", "white", "tan"], has_collar: false, breed_guess: null }),
    ).toEqual([
      ["Tamaño", "Mediano"],
      ["Color", "Café, blanco y café claro"],
      ["Sexo", "Macho"],
      ["Collar", "No"],
    ]);
  });

  it("dice desde dónde mide la distancia", () => {
    expect(distancePhrase(1234, null)).toBe("a 1,2\u00a0km");
    expect(distancePhrase(1234, "Sarco")).toBe("a 1,2\u00a0km de Sarco");
    expect(distancePhrase(100, null)).toBe("muy cerca");
    expect(distancePhrase(100, "Sarco")).toBe("muy cerca de Sarco");
    expect(distancePhrase(1234, "Centro")).toBe("a 1,2\u00a0km del Centro");
  });
});

describe("zonas", () => {
  it("son entre 12 y 20, con id único y dentro del valle", () => {
    expect(ZONES.length).toBeGreaterThanOrEqual(12);
    expect(ZONES.length).toBeLessThanOrEqual(20);
    expect(new Set(ZONES.map((z) => z.id)).size).toBe(ZONES.length);
    for (const zone of ZONES) {
      expect(zone.lat).toBeGreaterThan(-17.5);
      expect(zone.lat).toBeLessThan(-17.3);
      expect(zone.lng).toBeGreaterThan(-66.35);
      expect(zone.lng).toBeLessThan(-66.0);
    }
  });

  it("mide distancias y nombra la zona más cercana sin fingir precisión", () => {
    // Un grado de latitud son unos 111 km.
    expect(distanceMeters({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBeCloseTo(111_195, -1);
    const sacaba = ZONES.find((z) => z.id === "sacaba")!;
    expect(zoneLabel(sacaba)).toBe("Sacaba");
    expect(zoneLabel({ lat: sacaba.lat + 0.02, lng: sacaba.lng })).toBe("cerca de Sacaba");
    expect(zoneLabel({ lat: -16.5, lng: -68.15 })).toBeNull();
  });
});

describe("parseRows", () => {
  const good = { ...bare, photo_path: null, distance_m: 0 };

  it("descarta la fila mala, cuenta las recibidas y solo registra los campos", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const page = Array.from({ length: PAGE_SIZE }, () => good);
    const { rows, received } = parseRows(reportSummary, [...page.slice(1), { ...good, lat: "secreto", name: 7 }]);
    expect([rows.length, received]).toEqual([PAGE_SIZE - 1, PAGE_SIZE]);
    expect(nextSkip(received, 1)).toBe(PAGE_SIZE);
    expect(warn).toHaveBeenCalledExactlyOnceWith("Aviso descartado por campos inválidos: name, lat");
    warn.mockRestore();
  });

  it("falla si no sirve ninguna fila o la respuesta no es una lista", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(() => parseRows(reportSummary, [{}])).toThrow();
    expect(() => parseRows(reportSummary, { error: true })).toThrow();
    expect(parseRows(reportSummary, [])).toEqual({ rows: [], received: 0 });
    warn.mockRestore();
  });

  it("descarta un color desconocido sin perder el aviso", () => {
    const detail = reportDetail.parse({ ...bare, colors: ["brown", "purple"], photo_paths: [] });
    expect(detail.colors).toEqual(["brown"]);
  });
});

describe("posición del teléfono", () => {
  const here = { lat: -17.391, lng: -66.155, zone: null };

  it("sigue al teléfono solo si se movió", () => {
    expect(followPosition(here, { latitude: -17.3915, longitude: -66.1552 })).toBe(here);
    expect(followPosition(here, { latitude: -17.4012, longitude: -66.155 })).toEqual({ ...here, lat: -17.401 });
  });

  it("no pisa una zona elegida", () => {
    const zone = { ...here, zone: "centro" };
    expect(followPosition(zone, { latitude: 0, longitude: 0 })).toBe(zone);
    expect(followPosition(null, { latitude: 0, longitude: 0 })).toBeNull();
  });

  it("solo vale el último pedido", () => {
    const requests = latestOnly();
    const cancelled = requests.start();
    requests.cancel();
    expect(cancelled()).toBe(false);
    const older = requests.start();
    const newer = requests.start();
    expect([older(), newer()]).toEqual([false, true]);
  });
});
