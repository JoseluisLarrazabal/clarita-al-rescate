import { describe, expect, it } from "vitest";

import {
  canReunite,
  editChanges,
  editOf,
  mineProblem,
  myReport,
  publicPaths,
  situation,
  sortMine,
  visibleAt,
  type MyReport,
} from "./mine";

const report = (patch: Partial<MyReport> = {}): MyReport => ({
  id: "00000000-0000-4000-8000-000000000001",
  kind: "lost",
  status: "active",
  name: "Toby",
  description: null,
  verification_question: null,
  seen_at: "2026-12-09T16:00:00+00:00",
  public_after: "2026-12-09T16:07:00+00:00",
  hidden_at: null,
  client_ref: null,
  report_attributes: null,
  report_photos: [{ position: 0, public_path: "a.jpg", process_status: "done", bbox: [0, 0, 1, 1] }],
  ...patch,
});

const photo = (process_status: MyReport["report_photos"][number]["process_status"], bbox: number[] | null = null) => ({
  position: 0,
  public_path: process_status === "done" ? "a.jpg" : null,
  process_status,
  bbox,
});

const later = Date.parse("2026-12-09T17:00:00Z");

describe("situation", () => {
  it("se ve al cerrar la tanda de 15 min", () => {
    const at = Date.parse("2026-12-09T16:15:00Z");
    expect(visibleAt("2026-12-09T16:07:00+00:00")).toBe(at);
    // Justo en el borde de una tanda también espera la tanda entera.
    expect(visibleAt("2026-12-09T16:00:00+00:00")).toBe(at);
    expect(situation(report(), at - 1)).toBe("waiting");
    expect(situation(report(), at)).toBe("published");
    expect(situation(report({ kind: "sheltered" }), at - 1)).toBe("waiting");
    expect(situation(report({ kind: "sighted" }), at - 1)).toBe("waitingDelayed");
    expect(situation(report({ kind: "community" }), at - 1)).toBe("waitingDelayed");
  });

  it.each([
    ["hidden", { hidden_at: "2026-12-09T16:30:00+00:00", status: "reunited" as const }],
    ["reunited", { status: "reunited" as const }],
    ["closed", { status: "closed" as const }],
    ["processing", { report_photos: [photo("done", [0, 0, 1, 1]), photo("pending")] }],
    ["processing", { report_photos: [photo("failed")] }],
    ["rejected", { report_photos: [photo("done", [0, 0, 1, 1]), photo("rejected")] }],
    ["noDog", { report_photos: [photo("done")] }],
    ["published", { report_photos: [photo("done"), photo("done", [0, 0, 1, 1])] }],
    ["published", { report_photos: [] }],
  ])("%s", (expected, patch) => {
    expect(situation(report(patch), later)).toBe(expected);
  });
});

it("activos primero, sin desordenar cada grupo; oculto no cuenta como activo", () => {
  const list = [
    report({ name: "cerrado", status: "closed" }),
    report({ name: "uno" }),
    report({ name: "oculto", hidden_at: "2026-12-09T16:30:00+00:00" }),
    report({ name: "dos" }),
  ];
  expect(sortMine(list).map((r) => r.name)).toEqual(["uno", "dos", "cerrado", "oculto"]);
});

it("las fotos van por posición y sin las que no están listas", () => {
  const photos = [
    { ...photo("done"), position: 2, public_path: "c.jpg" },
    { ...photo("pending"), position: 1 },
    { ...photo("done"), position: 0 },
  ];
  expect(publicPaths(report({ report_photos: photos }))).toEqual(["a.jpg", "c.jpg"]);
});

it("reunido: solo perdido o en refugio, sin reunir ni ocultar", () => {
  expect(canReunite(report())).toBe(true);
  expect(canReunite(report({ kind: "sheltered", status: "closed" }))).toBe(true);
  expect(canReunite(report({ kind: "sighted" }))).toBe(false);
  expect(canReunite(report({ kind: "community" }))).toBe(false);
  expect(canReunite(report({ status: "reunited" }))).toBe(false);
  expect(canReunite(report({ hidden_at: "2026-12-09T16:30:00+00:00" }))).toBe(false);
});

describe("editar", () => {
  const before = editOf(
    report({
      name: "Toby",
      report_attributes: { size: "small", sex: "unknown", colors: ["tan", "white"], has_collar: true, breed_guess: null },
    }),
  );

  it("sin cambios no escribe nada (el orden de los colores no cuenta)", () => {
    expect(before.sex).toBeNull();
    expect(editChanges(before, { ...before, colors: ["white", "tan"] })).toEqual({ report: null, attributes: null });
  });

  it("solo manda lo que cambió; vaciar un texto es null y quitar el sexo es unknown", () => {
    expect(editChanges(before, { ...before, name: "  ", size: null })).toEqual({
      report: { name: null },
      attributes: { size: null },
    });
    expect(editChanges({ ...before, sex: "male" }, before).attributes).toEqual({ sex: "unknown" });
  });

  it("tras un fallo va todo", () => {
    expect(editChanges(null, before)).toEqual({
      report: { name: "Toby", description: null, verification_question: null },
      attributes: { size: "small", sex: "unknown", colors: ["tan", "white"], has_collar: true },
    });
  });
});

it.each([
  [{ code: "KR001" }, "quota"],
  [{ code: "23514" }, "invalid"],
  [{ code: "KR004" }, "invalid"],
  [{ code: "KR005" }, "reunited"],
  [{ code: "KR008" }, "suspended"],
  [{ code: "user_banned" }, "suspended"],
  [{ code: "42501", status: 403 }, "denied"],
  [{ code: "sin_cambios" }, "unchanged"],
  [{ code: "", status: 0 }, "offline"],
  [new Error("timeout"), "offline"],
  [{ status: 500 }, "failed"],
  [undefined, "failed"],
])("mineProblem %j → %s", (error, expected) => {
  expect(mineProblem(error)).toBe(expected);
});

it("lee la fila de PostgREST: sin atributos, y un color que no conoce se descarta", () => {
  const row = {
    ...report(),
    report_attributes: { size: null, sex: null, colors: ["tan", "violeta"], has_collar: null, breed_guess: null },
  };
  expect(myReport.parse(row).report_attributes?.colors).toEqual(["tan"]);
  expect(myReport.parse({ ...row, report_attributes: null }).report_attributes).toBeNull();
});
