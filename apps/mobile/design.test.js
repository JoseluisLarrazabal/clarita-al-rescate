const assert = require("node:assert");
const { readFileSync } = require("node:fs");
const { test } = require("node:test");
const { color, radius, space, status, typography } = require("@clarita/shared/tokens");
const { expo } = require("./app.json");

const doc = readFileSync(require.resolve("../../docs/DESIGN.md"), "utf8");
// Filas de tabla "| `prefijo.nombre` | celda | …" como { nombre: [celdas] }.
const rows = (prefix) =>
  Object.fromEntries(
    [...doc.matchAll(new RegExp(`^\\| \`${prefix}\\.([\\w-]+)\` \\|(.+)\\|$`, "gm"))].map(([, name, cells]) => [
      name,
      cells.split("|").map((cell) => cell.trim()),
    ]),
  );
// Valores en línea "`prefijo.nombre` 12" como { nombre: 12 }.
const inline = (prefix) =>
  Object.fromEntries(
    [...doc.matchAll(new RegExp(`\`${prefix}\\.([\\w-]+)\` (\\d+)`, "g"))].map(([, name, value]) => [name, Number(value)]),
  );

test("DESIGN.md y los tokens dicen los mismos colores", () => {
  assert.deepStrictEqual(Object.fromEntries(Object.entries(rows("color")).map(([name, cells]) => [name, cells[1]])), {
    ...color,
  });
});

test("DESIGN.md y los tokens dicen los mismos cinco estados", () => {
  assert.deepStrictEqual(
    Object.fromEntries(
      Object.entries(rows("status")).map(([name, [label, fill, text, ring]]) => [name, { label, fill, text, ring }]),
    ),
    Object.fromEntries(Object.entries(status).map(([name, { icon, ...rest }]) => [name, rest])),
  );
});

test("DESIGN.md y los tokens dicen los mismos radios, espacios y tamaños de letra", () => {
  assert.deepStrictEqual(inline("radius"), { ...radius });
  assert.deepStrictEqual(inline("space"), { ...space });
  assert.deepStrictEqual(
    inline("size"),
    Object.fromEntries(Object.entries(typography.size).map(([name, [px]]) => [name, px])),
  );
});

test("el identificador de la app no cambia (docs/INVARIANTS.md, O3)", () => {
  assert.strictEqual(expo.android.package, "app.claritaalrescate");
  assert.strictEqual(expo.ios.bundleIdentifier, "app.claritaalrescate");
});
