import { describe, expect, it } from "vitest";
import { color, status, typography } from "./tokens";

// Luminancia relativa y razón de contraste de WCAG 2.x.
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

type Name = keyof typeof color;
const textPairs: [Name, Name][] = [
  ["ink", "bg"],
  ["ink", "surface"],
  ["ink", "selected"],
  ["ink", "accent"],
  ["ink-2", "bg"],
  ["ink-2", "surface"],
  ["ink-2", "selected"],
  ["on-primary", "primary"],
  ["on-primary", "primary-pressed"],
  ["on-primary", "ink"],
  ["primary", "bg"],
  ["primary", "surface"],
];
// Aros, bordes de control e iconos: 3:1.
const ringPairs: [Name, Name][] = [
  ["line", "bg"],
  ["line", "surface"],
  ["primary", "selected"],
];

describe("contraste WCAG", () => {
  it("la fórmula da 21:1 entre blanco y negro", () => {
    expect(contrast("#FFFFFF", "#000000")).toBeCloseTo(21, 5);
  });
  it.each(textPairs)("texto %s sobre %s ≥ 4,5:1", (fg, bg) => {
    expect(contrast(color[fg], color[bg])).toBeGreaterThanOrEqual(4.5);
  });
  it.each(ringPairs)("aro %s sobre %s ≥ 3:1", (fg, bg) => {
    expect(contrast(color[fg], color[bg])).toBeGreaterThanOrEqual(3);
  });
  it.each(Object.entries(status))("estado %s: texto ≥ 4,5:1 y aro ≥ 3:1", (_, s) => {
    expect(contrast(s.text, s.fill)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(s.ring, color.bg)).toBeGreaterThanOrEqual(3);
    expect(contrast(s.ring, color.surface)).toBeGreaterThanOrEqual(3);
  });
  // El error de un input va escrito en el color de "Perdido".
  it.each(["bg", "surface"] as const)("error sobre %s ≥ 4,5:1", (bg) => {
    expect(contrast(status.lost.fill, color[bg])).toBeGreaterThanOrEqual(4.5);
  });
  it("ningún tamaño de letra baja de 14", () => {
    for (const [px] of Object.values(typography.size)) expect(px).toBeGreaterThanOrEqual(14);
  });
});
