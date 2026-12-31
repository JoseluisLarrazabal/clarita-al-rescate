import { describe, expect, it } from "vitest";

import {
  contactRequest,
  hasMatches,
  matchCandidate,
  requestDraft,
  requestProblem,
  requestsFor,
  whatsappNumber,
  whatsappUrl,
} from "./contact";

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
    [{ code: "user_banned", status: 400 }, "suspended"],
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

describe("solicitudes recibidas", () => {
  const request = (n: number, report: string, day: string) =>
    contactRequest.parse({
      id: `00000000-0000-4000-a000-00000000000${n}`,
      report_id: report,
      message: " Hola\u202e \n\n\nsoy yo ",
      answer: "\u200b",
      status: n === 1 ? "accepted" : "pending",
      created_at: `2026-12-${day}T10:00:00+00:00`,
    });
  const mine = "00000000-0000-4000-8000-000000000009";

  it("se leen limpias", () => {
    expect(request(1, mine, "01")).toMatchObject({ message: "Hola\nsoy yo", answer: null });
  });

  it("van por antigüedad, sin importar el estado ni el orden en que llegan", () => {
    const list = [request(3, mine, "03"), request(1, mine, "01"), request(2, "00000000-0000-4000-8000-000000000008", "02")];
    expect(requestsFor(mine, list).map((r) => r.id.at(-1))).toEqual(["1", "3"]);
  });

  it("un mensaje o respuesta de puros invisibles no se puede enviar", () => {
    expect(requestDraft("\u200b\u202e", "\u2800", true).missing).toEqual({ message: true, answer: true });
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
