import assert from "node:assert";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";

import { CODE, reset, session, SESSION_KEY, world } from "./testing/fakes.mjs";
import { draft, lost, open, photo, record, settle, storedSession } from "./testing/app.mjs";

beforeEach(() => reset());

const REPORT = "00000000-0000-4000-9000-000000000900";

/** La app con la sesión de una cuenta. */
async function signedIn() {
  const app = await open();
  const request = await app.requestCode("vecina@example.com");
  assert.strictEqual(await app.verifyCode(request, CODE), "ok");
  return { app, userId: storedSession().user.id };
}

const stored = () => [...world.storage.values()].join(" ");

test("enviadas y recibidas se piden por separado, con las columnas una por una", async () => {
  const { app, userId } = await signedIn();
  world.contacts = [
    { id: "00000000-0000-4000-a000-000000000001", report_id: REPORT, requester: userId, author: "otra", status: "pending" },
    { id: "00000000-0000-4000-a000-000000000002", report_id: REPORT, requester: "otra", author: userId, status: "accepted" },
  ];
  const { sent, received } = await app.fetchContacts(userId);
  assert.deepStrictEqual(sent.map((r) => r.id), [world.contacts[0].id]);
  assert.deepStrictEqual(received.map((r) => r.id), [world.contacts[1].id]);
});

test("pedir manda solo aviso, mensaje y respuesta, y refresca; los errores llegan con su código", async () => {
  const { app } = await signedIn();
  await app.sendRequest(REPORT, { message: "Lo vi", answer: null });
  assert.deepStrictEqual(world.writes, [{ table: "contact_requests", report_id: REPORT, message: "Lo vi", answer: null }]);
  assert.ok(world.invalidated.includes("contacts"));

  for (const [code, status] of [["KR006", 400], ["KR008", 400], ["23505", 409]]) {
    world.replies.set("request", () => new Response(JSON.stringify({ code, message: "no" }), { status }));
    await assert.rejects(app.sendRequest(REPORT, { message: "Lo vi", answer: null }), { code });
  }
});

test("la política dice que no: se renueva el token una sola vez", async () => {
  const { app } = await signedIn();
  world.replies.set("request", () => new Response('{"code":"42501","message":"rls"}', { status: 403 }));
  const before = world.calls.length;
  await assert.rejects(app.sendRequest(REPORT, { message: "Lo vi", answer: null }), { code: "42501" });
  assert.deepStrictEqual(world.calls.slice(before), ["request", "refresh", "request"]);
});

test("el WhatsApp se pide al tocar, abre wa.me y no queda en disco ni en la caché", async () => {
  const { app } = await signedIn();
  world.whatsapp = "+59171234567";
  assert.strictEqual(await app.openWhatsapp("00000000-0000-4000-a000-000000000001"), true);
  assert.deepStrictEqual(world.opened, ["https://wa.me/59171234567"]);
  assert.ok(!stored().includes("71234567"));
  assert.ok(!JSON.stringify([...app.queryClient.data]).includes("71234567"));
});

test("sin número no se abre nada, y algo que no es un número tampoco", async () => {
  const { app } = await signedIn();
  assert.strictEqual(await app.openWhatsapp("00000000-0000-4000-a000-000000000001"), false);
  for (const value of ["https://mal.example", "+59171234567?text=paga", ""]) {
    world.whatsapp = value;
    await assert.rejects(app.openWhatsapp("00000000-0000-4000-a000-000000000001"));
  }
  assert.deepStrictEqual(world.opened, []);
});

const ID = "00000000-0000-4000-a000-000000000001";
const match = (id, status = "suggested") => ({ match_id: id, match_status: status });

/** true si `promise` termina sin que nada más avance. */
const settles = (promise) =>
  Promise.race([promise.then(() => true), new Promise((resolve) => setTimeout(resolve, 500, false))]);

test("responder manda esa solicitud y lo elegido, y devuelve lo que dice la base", async () => {
  const { app } = await signedIn();
  assert.strictEqual(await app.respondRequest(ID, true), true);
  assert.strictEqual(await app.respondRequest(ID, false), true);
  assert.deepStrictEqual(world.rpc, [
    { name: "respond", request_id: ID, accept: true },
    { name: "respond", request_id: ID, accept: false },
  ]);
  world.replies.set("respond", () => new Response("false"));
  assert.strictEqual(await app.respondRequest(ID, true), false);
});

test("pedir el número manda solo la solicitud, y el número no sale por consola", async (t) => {
  const { app } = await signedIn();
  const printed = [];
  for (const level of ["log", "info", "warn", "error", "debug", "trace"]) {
    t.mock.method(console, level, (...args) => printed.push(args.map(String).join(" ")));
  }
  world.whatsapp = "+59171234567";
  await app.openWhatsapp(ID);
  world.failOpen = true;
  await assert.rejects(app.openWhatsapp(ID), (error) => !String(error.stack).includes("71234567"));
  assert.deepStrictEqual(world.rpc, [
    { name: "whatsapp", request_id: ID },
    { name: "whatsapp", request_id: ID },
  ]);
  assert.ok(!printed.join(" ").includes("71234567"));
});

test("lo confirmado se ve ya y nadie espera la relectura", async () => {
  const { app, userId } = await signedIn();
  const contacts = ["contacts", userId];
  const matches = ["matches", userId, REPORT];
  app.queryClient.setQueryData(contacts, { sent: [], received: [{ id: ID, status: "pending" }] });
  app.queryClient.setQueryData(matches, [match("m1"), match("m2")]);
  world.holdRefresh = new Promise(() => {});

  assert.ok(await settles(app.sendRequest(REPORT, { message: "Lo vi", answer: null })));
  assert.ok(await settles(app.respondRequest(ID, true)));
  const { sent, received } = app.queryClient.getQueryData(contacts);
  assert.deepStrictEqual([sent[0].report_id, sent[0].status, received[0].status], [REPORT, "pending", "accepted"]);

  const lostReport = { userId, reportId: REPORT };
  const shown = () => app.queryClient.getQueryData(matches).map((m) => `${m.match_id} ${m.match_status}`);
  assert.ok(await settles(app.decideMatch(lostReport, match("m1"), false)));
  assert.deepStrictEqual(shown(), ["m2 suggested"]);
  assert.ok(await settles(app.decideMatch(lostReport, match("m1"))));
  assert.deepStrictEqual(shown(), ["m2 suggested", "m1 suggested"]);
  assert.ok(await settles(app.decideMatch(lostReport, match("m2"), true)));
  assert.deepStrictEqual(shown(), ["m2 confirmed", "m1 suggested"]);
  // Deshacer es sin `is_same`.
  assert.deepStrictEqual(world.writes.slice(1), [
    { match_id: "m1", is_same: false },
    { match_id: "m1" },
    { match_id: "m2", is_same: true },
  ]);
  assert.ok(world.invalidated.includes("contacts") && world.invalidated.includes("matches"));
});

test("lo que la base no confirmó no se escribe en la caché", async () => {
  const { app, userId } = await signedIn();
  app.queryClient.setQueryData(["contacts", userId], { sent: [], received: [{ id: ID, status: "pending" }] });
  app.queryClient.setQueryData(["matches", userId, REPORT], [match("m1")]);
  world.replies.set("respond", () => new Response("false"));
  world.replies.set("decide", () => new Response("false"));
  await app.respondRequest(ID, true);
  await app.decideMatch({ userId, reportId: REPORT }, match("m1"), false);
  assert.strictEqual(app.queryClient.getQueryData(["contacts", userId]).received[0].status, "pending");
  assert.deepStrictEqual(app.queryClient.getQueryData(["matches", userId, REPORT]), [match("m1")]);
});

test("deslizar pide todo aunque sea reciente; al volver, solo lo viejo", async () => {
  const { app } = await signedIn();
  app.pullContacts();
  assert.deepStrictEqual(world.refetched, [
    { queryKey: ["contacts"], type: "active" },
    { queryKey: ["matches"], type: "active" },
    { queryKey: ["reports", "one"], type: "active" },
  ]);
  world.refetched.length = 0;
  app.refetchStaleContacts();
  assert.ok(world.refetched.every((filters) => filters.stale));
});

test("lo privado solo se pide mientras siga abierta esa cuenta", async () => {
  const { app, userId } = await signedIn();
  const enabled = () => [
    app.useContacts(userId).enabled,
    app.useProfile(userId).enabled,
    app.useMatches(userId, REPORT, true).enabled,
  ];
  assert.deepStrictEqual(enabled(), [true, true, true]);
  assert.strictEqual(app.useContacts("otra").enabled, false);
  // La sesión muere con la pantalla abierta.
  world.storage.delete(SESSION_KEY);
  await app.readAccount();
  assert.deepStrictEqual(enabled(), [false, false, false]);
});

test("cerrar sesión no deja solicitudes ni coincidencias en la caché", async () => {
  const { app, userId } = await signedIn();
  app.queryClient.setQueryData(["contacts", userId], { sent: [], received: [{ message: "hola" }] });
  app.queryClient.setQueryData(["matches", userId, REPORT], [{}]);
  assert.strictEqual(await app.signOut(), "ok");
  assert.strictEqual(app.queryClient.getQueryData(["contacts", userId]), undefined);
  assert.strictEqual(app.queryClient.getQueryData(["matches", userId, REPORT]), undefined);
});

test("una cuenta suspendida (KR008): el aviso en cola no se reintenta solo", async () => {
  const app = await open();
  world.replies.set("publish", () => new Response('{"code":"KR008","message":"suspended"}', { status: 400 }));
  await app.enqueue(draft, [photo()]);
  await settle(app);
  assert.strictEqual(record().problem, "suspended");
  const calls = world.calls.length;
  await app.send();
  await settle(app);
  assert.strictEqual(world.calls.length, calls);
  // A mano sí.
  world.replies.clear();
  await app.send(true);
  await settle(app);
  assert.strictEqual(record(), null);
});

const banned = () =>
  new Response('{"code":400,"error_code":"user_banned","msg":"Invalid Refresh Token: User Banned"}', { status: 400 });
const count = (route) => world.calls.filter((name) => name === route).length;

test("Auth dice user_banned al renovar: suspendida, sin reintentos, sin anónima y se puede salir", async () => {
  const { app } = await signedIn();
  world.replies.set("refresh", banned);
  // El token vence y hay que renovar.
  world.clock += 2 * 3_600_000;
  await app.readAccount();
  assert.strictEqual(app.useAccount().status, "suspended");
  assert.strictEqual(storedSession(), null);
  assert.strictEqual(count("refresh"), 1);

  const before = [count("signup"), count("refresh")];
  await assert.rejects(app.ensureSession(), { code: "user_banned" });
  await app.enqueue(draft, [photo()]);
  await settle(app);
  assert.strictEqual(record().problem, "suspended");
  assert.strictEqual(await app.signOut(), "pending");
  await app.discard(record().clientRef);
  assert.deepStrictEqual([count("signup"), count("refresh")], before);
  assert.strictEqual(app.useAccount().status, "suspended");

  assert.strictEqual(await app.signOut(), "ok");
  assert.strictEqual(app.useAccount().status, "guest");
  assert.strictEqual(world.storage.get("clarita.suspendida"), undefined);
});

test("suspendida con un perdido en cola: queda como suspendida, no como 'falta la cuenta'", async () => {
  const { app } = await signedIn();
  world.replies.set("refresh", banned);
  world.clock += 2 * 3_600_000;
  await app.enqueue(lost, [photo()]);
  await settle(app);
  assert.strictEqual(record().problem, "suspended");
  assert.strictEqual(count("publish"), 0);
});

test("si Auth vuelve a dar un token, la suspensión se olvida", async () => {
  const { app, userId } = await signedIn();
  world.storage.set("clarita.suspendida", "1");
  await app.readAccount();
  assert.strictEqual(app.useAccount().status, "suspended");
  // Levantada: la sesión guardada vence, se renueva y vuelve.
  world.storage.set(SESSION_KEY, JSON.stringify(session(userId, -10, false)));
  await app.readAccount();
  await settle(app);
  assert.strictEqual(app.useAccount().status, "account");
});

test("P6: el aviso anti-estafa está al pedir, al responder y al aceptar", () => {
  const read = (name) => readFileSync(new URL(`../components/${name}.tsx`, import.meta.url), "utf8");
  for (const key of ["antiEstafa", "antiEstafaFoto", "antiEstafaLugar"]) {
    assert.ok(read("AntiScam").includes(`textos.${key},`) || read("AntiScam").includes(`textos.${key}]`), key);
  }
  assert.match(read("useContact"), /function RequestSheet[\s\S]*<AntiScam \/>/);
  const requests = read("Requests");
  assert.match(requests, /<>\s*<AntiScam \/>/);
  assert.match(requests, /<ConfirmSheet[\s\S]*<AntiScam \/>[\s\S]*<\/ConfirmSheet>/);
});
