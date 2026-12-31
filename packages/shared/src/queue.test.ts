import { describe, expect, it } from "vitest";

import { isDeadSession, nextStep, parsePending, publishArgs, type Pending, type Step } from "./queue";

const photo = { file: "f0f0f0f0-0000-4000-8000-000000000001.jpg", path: null, uploaded: false };
const item: Extract<Pending, { kind: "sighted" }> = {
  kind: "sighted",
  clientRef: "c1a41a00-0000-4000-8000-000000000001",
  photos: [photo],
  lat: -17.3936512,
  lng: -66.1569123,
  zoneId: null,
  hoursAgo: 0,
  seenAt: "2026-12-23T10:00:00.000Z",
  size: null,
  colors: [],
  hasCollar: null,
  note: "  ",
  triedBy: [],
  discarding: false,
  problem: null,
};

// Las formas de error son las que devuelve el Supabase local.
describe("nextStep", () => {
  const cases: [string, unknown, Step][] = [
    ["foto ya subida", { statusCode: "409", code: "KeyAlreadyExists", status: 400 }, "exists"],
    ["sin red en PostgREST", { code: "", status: 0 }, "later"],
    ["sin red en Storage", { name: "StorageUnknownError" }, "later"],
    ["sin red en Auth", { name: "AuthRetryableFetchError", status: 0 }, "later"],
    ["tiempo agotado", new Error("timeout"), "later"],
    ["5xx", { code: "", status: 503 }, "later"],
    ["429", { code: "over_request_rate_limit", status: 429 }, "later"],
    ["sesiones anónimas apagadas", { code: "anonymous_provider_disabled", status: 422 }, "later"],
    ["tope de la hora", { code: "KR001", status: 400 }, "quota"],
    ["foto inválida", { code: "KR003", status: 400 }, "reupload"],
    ["datos inválidos", { code: "KR004", status: 400 }, "fix"],
    ["falta cuenta", { code: "KR002", status: 400 }, "account"],
    ["cuenta suspendida", { code: "KR008", status: 400 }, "suspended"],
    ["cuenta suspendida al renovar", { code: "user_banned", status: 400 }, "suspended"],
    ["enum o uuid mal", { code: "22P02", status: 400 }, "fix"],
    ["colors anidado", { code: "0A000", status: 400 }, "fix"],
    ["foto muy grande", { statusCode: "413", code: "EntityTooLarge", status: 400 }, "fix"],
    ["usuario borrado (llega como 409)", { code: "23503", status: 409 }, "newSession"],
    ["refresh token muerto", { code: "refresh_token_not_found", status: 400 }, "newSession"],
    ["sin sesión", { code: "42501", status: 401 }, "refresh"],
    ["JWT malo en PostgREST", { code: "PGRST301", status: 401 }, "refresh"],
    ["Storage rechaza", { statusCode: "403", code: "AccessDenied", status: 400 }, "refresh"],
    ["nada", undefined, "later"],
  ];
  it.each(cases)("%s", (_, error, step) => {
    expect(nextStep(error)).toBe(step);
  });

  it("solo da por muerta la sesión ante un error de Auth que lo diga", () => {
    expect(isDeadSession({ name: "AuthSessionMissingError" })).toBe(true);
    expect(isDeadSession({ name: "AuthUnknownError", status: 403 })).toBe(false);
  });
});

describe("registro en disco", () => {
  it("lee lo que guardó", () => {
    expect(parsePending(JSON.stringify(item))).toEqual(item);
  });

  it.each(["", "{", "null", "[]", "{}", JSON.stringify({ ...item, lat: "x" }), JSON.stringify({ ...item, hoursAgo: 2 })])(
    "descarta %j",
    (raw) => expect(parsePending(raw)).toBeNull(),
  );
});

describe("publishArgs", () => {
  const uploaded = (path: string) => ({ ...photo, path, uploaded: true });
  const lost: Extract<Pending, { kind: "lost" }> = {
    kind: "lost",
    clientRef: item.clientRef,
    photos: [uploaded("u/b.jpg"), uploaded("u/a.jpg")],
    lat: item.lat,
    lng: item.lng,
    zoneId: null,
    seenAt: item.seenAt,
    size: null,
    sex: null,
    colors: [],
    hasCollar: null,
    name: " ",
    description: "",
    question: "",
    triedBy: [],
    discarding: false,
    problem: null,
  };

  it("un perdido manda las fotos en su orden y omite lo vacío", () => {
    expect(publishArgs(lost)).toEqual({
      client_ref: item.clientRef,
      kind: "lost",
      lat: item.lat,
      lng: item.lng,
      seen_at: item.seenAt,
      photo_paths: ["u/b.jpg", "u/a.jpg"],
    });
  });

  it("manda nombre, señas, sexo y pregunta de un perdido", () => {
    const args = publishArgs({ ...lost, name: " Toby ", description: " mancha ", sex: "male", question: " ¿oreja? " });
    expect(args).toMatchObject({ name: "Toby", description: "mancha", sex: "male", verification_question: "¿oreja?" });
  });

  it("un registro sin fotos o con más de 5 está roto", () => {
    expect(parsePending(JSON.stringify(lost))).toEqual(lost);
    expect(parsePending(JSON.stringify({ ...lost, photos: [] }))).toBeNull();
    expect(parsePending(JSON.stringify({ ...lost, photos: Array(6).fill(photo) }))).toBeNull();
  });

  it("manda el punto exacto y omite lo que no se eligió", () => {
    expect(publishArgs({ ...item, photos: [uploaded("u/f.jpg")] })).toEqual({
      client_ref: item.clientRef,
      kind: "sighted",
      lat: -17.3936512,
      lng: -66.1569123,
      seen_at: item.seenAt,
      photo_paths: ["u/f.jpg"],
    });
  });

  it("manda las señas elegidas, también un collar en falso", () => {
    const args = publishArgs({ ...item, photos: [uploaded("p")], size: "small", colors: ["black"], hasCollar: false, note: " cojea " });
    expect(args).toMatchObject({ size: "small", colors: ["black"], has_collar: false, description: "cojea" });
  });
});
