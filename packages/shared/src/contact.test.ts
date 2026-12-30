import { describe, expect, it } from "vitest";

import { hasMatches, matchCandidate, requestDraft, requestProblem, whatsappNumber, whatsappUrl } from "./contact";

const candidate = {
  match_id: "00000000-0000-4000-8000-000000000001",
  similarity: "high",
  match_status: "suggested",
  id: "00000000-0000-4000-8000-000000000002",
  kind: "sighted",
  name: null,
  description: null,
  lat: -17.39,
  lng: -66.15,
  seen_at: "2026-12-09T16:00:00+00:00",
  size: null,
  sex: null,
  colors: null,
  has_collar: null,
  breed_guess: null,
  photo_paths: ["a.jpg"],
  verification_question: null,
  distance_m: 800,
};

describe("candidatos", () => {
  it("el puntaje, si llegara, no pasa del borde", () => {
    expect(matchCandidate.parse({ ...candidate, score: 0.91 })).toEqual(candidate);
  });

  it.each([{ similarity: "0.87" }, { match_status: "rejected" }, { match_id: "x" }])("descarta %j", (patch) => {
    expect(matchCandidate.safeParse({ ...candidate, ...patch }).success).toBe(false);
  });

  it("solo un perdido activo y ya visible tiene coincidencias", () => {
    expect(hasMatches("lost", "published")).toBe(true);
    expect(hasMatches("lost", "processing")).toBe(true);
    for (const situation of ["waiting", "closed", "hidden", "reunited"] as const) {
      expect(hasMatches("lost", situation)).toBe(false);
    }
    expect(hasMatches("sheltered", "published")).toBe(false);
  });
});

describe("solicitud", () => {
  it("recorta y exige mensaje, y respuesta si hay pregunta", () => {
    expect(requestDraft("  Lo vi  ", "", false)).toEqual({ draft: { message: "Lo vi", answer: null }, missing: null });
    expect(requestDraft(" \n ", " ", true).missing).toEqual({ message: true, answer: true });
    expect(requestDraft("Hola", " una mancha ", true)).toEqual({
      draft: { message: "Hola", answer: "una mancha" },
      missing: null,
    });
    // Sin pregunta, una respuesta escrita no se manda.
    expect(requestDraft("Hola", "sobra", false).draft.answer).toBeNull();
  });

  it.each([
    [{ code: "KR006" }, "quota"],
    [{ code: "KR008" }, "suspended"],
    [{ code: "23505", status: 409 }, "exists"],
    [{ code: "42501", status: 403 }, "closed"],
    [{ code: "23503", status: 409 }, "closed"],
    [{ code: "", status: 0 }, "offline"],
    [new Error("timeout"), "offline"],
    [{ status: 500 }, "failed"],
    [undefined, "failed"],
  ])("requestProblem %j → %s", (error, expected) => {
    expect(requestProblem(error)).toBe(expected);
  });
});

describe("WhatsApp", () => {
  it("abre wa.me solo con los dígitos", () => {
    expect(whatsappUrl(whatsappNumber.parse("+59171234567")!)).toBe("https://wa.me/59171234567");
    expect(whatsappNumber.parse(null)).toBeNull();
  });

  it.each(["", "71234567", "+0123456789", "+591 71234567", "+59171234567?text=hola", "https://mal.example", 59171234567])(
    "rechaza %j",
    (value) => expect(whatsappNumber.safeParse(value).success).toBe(false),
  );
});
