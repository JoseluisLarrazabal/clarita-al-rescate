import { describe, expect, it } from "vitest";

import { cleanText, otherText } from "./text";

describe("texto de otra persona", () => {
  it("quita controles, marcas de dirección e invisibles", () => {
    expect(cleanText("Pa\u0000ga\u200b a\u202eqwe\u2066 mi\u00ad\u{e0041}go\ufeff")).toBe("Paga aqwe migo");
  });

  it("junta saltos y espacios seguidos", () => {
    expect(cleanText("  Hola \r\n\r\n \n\u2028\u2028Clarita:\t\t\u3000pague   ")).toBe("Hola\nClarita: pague");
  });

  it("deja tildes, eñes y emojis", () => {
    expect(cleanText("Café, niño 🐕")).toBe("Café, niño 🐕");
  });

  it("si no queda nada, un campo opcional es null", () => {
    expect(otherText.parse(" \u200b\n\u202e ")).toBeNull();
    expect(otherText.parse(null)).toBeNull();
  });
});
