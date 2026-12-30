import assert from "node:assert";
import { beforeEach, test } from "node:test";

import { CODE, reset, world } from "./testing/fakes.mjs";
import { open, storedSession } from "./testing/app.mjs";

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

test("responder y decidir devuelven lo que dice la base", async () => {
  const { app } = await signedIn();
  assert.strictEqual(await app.respondRequest("00000000-0000-4000-a000-000000000001", true), true);
  world.replies.set("respond", () => new Response("false"));
  assert.strictEqual(await app.respondRequest("00000000-0000-4000-a000-000000000001", true), false);

  assert.strictEqual(await app.decideMatch("m1", false), true);
  await app.decideMatch("m1");
  // Deshacer es sin `is_same`.
  assert.deepStrictEqual(world.writes, [{ match_id: "m1", is_same: false }, { match_id: "m1" }]);
  assert.ok(world.invalidated.includes("matches"));
});

test("cerrar sesión no deja solicitudes ni coincidencias en la caché", async () => {
  const { app, userId } = await signedIn();
  app.queryClient.setQueryData(["contacts", userId], { sent: [], received: [{ message: "hola" }] });
  app.queryClient.setQueryData(["matches", userId, REPORT], [{}]);
  assert.strictEqual(await app.signOut(), "ok");
  assert.strictEqual(app.queryClient.getQueryData(["contacts", userId]), undefined);
  assert.strictEqual(app.queryClient.getQueryData(["matches", userId, REPORT]), undefined);
});

test("una cuenta suspendida: el aviso en cola no se reintenta solo", async () => {
  const app = await open();
  const { draft, photo, record, settle } = await import("./testing/app.mjs");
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
