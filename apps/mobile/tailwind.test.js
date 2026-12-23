const assert = require("node:assert");
const { test } = require("node:test");
const postcss = require("postcss");
const tailwind = require("tailwindcss");
const config = require("./tailwind.config");

test("el tema reemplaza las paletas y tamaños por defecto", async () => {
  const raw = "text-xs text-sm bg-gray-500 bg-white p-10 rounded-lg font-bold text-body bg-status-shelter p-screen";
  const { css } = await postcss([tailwind({ ...config, content: [{ raw }] })]).process("@tailwind utilities;", {
    from: undefined,
  });
  for (const gone of ["text-xs", "text-sm", "bg-gray-500", "bg-white", "p-10", "rounded-lg", "font-bold"]) {
    assert(!css.includes(`.${gone} `), `${gone} no debería existir`);
  }
  for (const present of ["text-body", "bg-status-shelter", "p-screen"]) {
    assert(css.includes(`.${present} `), `falta ${present}`);
  }
});
