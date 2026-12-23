import { describe, expect, it } from "vitest";
import { dayInput, daysAgo, formatDistance, formatTimeAgo, maskDay, parseDay } from "./format";

describe("formatDistance", () => {
  it.each([
    [0, "muy cerca"],
    [499, "muy cerca"],
    [500, "0,5~km"],
    [999, "1,0~km"],
    [1234, "1,2~km"],
    [12_000, "12,0~km"],
  ])("%i m → %s", (meters, text) => {
    expect(formatDistance(meters)).toBe(text.replace("~", "\u00a0"));
  });
});

describe("formatTimeAgo", () => {
  const now = Date.parse("2026-12-23T12:00:00Z");
  const min = 1;
  const hour = 60;
  const day = 24 * hour;
  it.each([
    [-30 * min, "hace un momento"],
    [0, "hace un momento"],
    [14 * min, "hace un momento"],
    [15 * min, "hace 15~min"],
    [44 * min, "hace 30~min"],
    [59 * min, "hace 45~min"],
    [hour, "hace 1~h"],
    [day - 1, "hace 23~h"],
    [day, "hace 1~día"],
    [7 * day - 1, "hace 6~días"],
    [7 * day, "hace 1~semana"],
    [15 * day, "hace 2~semanas"],
  ])("hace %i minutos → %s", (minutes, text) => {
    expect(formatTimeAgo(new Date(now - minutes * 60_000).toISOString(), now)).toBe(text.replace("~", "\u00a0"));
  });
});

describe("fecha de la pérdida", () => {
  const now = new Date(2026, 11, 23, 9, 30).getTime();

  it("hoy es ahora; otro día, su mediodía", () => {
    expect(daysAgo(0, now)).toBe(new Date(now).toISOString());
    expect(daysAgo(7, now)).toBe(new Date(2026, 11, 16, 12).toISOString());
  });

  it("pone las barras al escribir", () => {
    expect(["0", "091", "09122026", "09/12/20261"].map(maskDay)).toEqual(["0", "09/1", "09/12/2026", "09/12/2026"]);
  });

  it("acepta un día pasado y hoy antes del mediodía, sin pasarse de ahora", () => {
    expect(parseDay("09/12/2026", now)).toBe(new Date(2026, 11, 9, 12).toISOString());
    expect(parseDay("23/12/2026", now)).toBe(new Date(now).toISOString());
    expect(dayInput(parseDay("09/12/2026", now)!)).toBe("09/12/2026");
  });

  it.each(["", "9/12/2026", "31/02/2026", "24/12/2026", "31/12/2019", "12/13/2026"])("rechaza %j", (input) =>
    expect(parseDay(input, now)).toBeNull(),
  );
});
