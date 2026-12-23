import { describe, expect, it } from "vitest";

import { parseWhatsapp, whatsappInput } from "./profile";

describe("parseWhatsapp", () => {
  it.each([
    ["71234567", "+59171234567"],
    ["61234567", "+59161234567"],
    [" 7123-4567 ", "+59171234567"],
    ["+591 7123 4567", "+59171234567"],
    ["+54 9 11 2345-6789", "+5491123456789"],
    ["+1 (415) 555.0100", "+14155550100"],
    ["\u202a+591 7123\u20114567\u202c", "+59171234567"],
    ["\u200e7123\u20134567\u200f", "+59171234567"],
  ])("%s → %s", (input, expected) => expect(parseWhatsapp(input)).toBe(expected));

  it.each([
    "41234567", // fijo
    "7123456", // falta un dígito
    "712345678",
    "59171234567", // sin "+"
    "+59141234567",
    "+591 712345678",
    "+0123456789",
    "+123456",
    "+1234567890123456",
    "7123456a",
    "++59171234567",
    "+",
    "-",
    " () - . ",
    "\u2014",
  ])("rechaza %s", (input) => expect(parseWhatsapp(input)).toBeNull());

  it("vacío es borrar", () => expect(parseWhatsapp("  ")).toBe(""));
});

describe("whatsappInput", () => {
  it("quita solo el prefijo de Bolivia", () => {
    expect(whatsappInput("+59171234567")).toBe("71234567");
    expect(whatsappInput("+5491123456789")).toBe("+5491123456789");
    expect(whatsappInput(null)).toBe("");
  });
});
