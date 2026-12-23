const assert = require("node:assert");
const { test } = require("node:test");
const { color } = require("@clarita/shared/tokens");
const { expo } = require("./app.json");

// app.json no puede importar los tokens: los colores se escriben a mano y aquí se comparan.
test("los colores de app.json son los de los tokens", () => {
  const [, splash] = expo.plugins.find((plugin) => plugin[0] === "expo-splash-screen");
  assert.strictEqual(splash.backgroundColor, color.bg);
  assert.strictEqual(expo.android.adaptiveIcon.backgroundColor, color.primary);
});
