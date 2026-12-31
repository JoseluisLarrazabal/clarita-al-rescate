import assert from "node:assert";
import { beforeEach, test } from "node:test";

import { connect, gate, RECORD_KEY, reset, snapshot, world } from "./testing/fakes.mjs";
import { draft, open, photo, record, savedPhotos, settle } from "./testing/app.mjs";

beforeEach(() => reset());

/** El aviso quedó en la base pero la respuesta no llegó. */
const loseResponse = () =>
  world.replies.set("publish", (serve) => {
    serve();
    throw new TypeError("Network request failed");
  });

async function publish(app, name) {
  assert.strictEqual(await app.enqueue(draft, [photo(name)]), true);
  await settle(app);
}

function assertNothingLeft() {
  assert.strictEqual(record(), null);
  assert.deepStrictEqual(savedPhotos(), []);
}

test("publica una vez y no deja nada en el teléfono", async () => {
  const app = await open();
  await publish(app);
  assert.strictEqual(world.reports.length, 1);
  assert.strictEqual(app.useOutbox().notice, "sent");
  assertNothingLeft();
});

test("descartar sin señal: al volver la señal no se publica", async () => {
  const app = await open();
  world.online = false;
  await publish(app);
  await app.discard(record().clientRef);
  connect();
  await settle(app);
  assert.strictEqual(world.reports.length, 0);
  assert.ok(!world.calls.includes("publish"));
  assertNothingLeft();
});

test("descartar sin señal tras perder la respuesta: queda marcado y se borra al volver", async () => {
  const app = await open();
  loseResponse();
  await publish(app);
  world.replies.clear();
  world.online = false;
  await app.discard(record().clientRef);
  assert.strictEqual(record().discarding, true);

  const again = await open();
  connect();
  await settle(again);
  assert.strictEqual(world.reports.length, 0);
  assert.strictEqual(again.useOutbox().notice, "deleted");
  assertNothingLeft();
});

test("descartar mientras sube la foto: nunca llama a publicar", async () => {
  const app = await open();
  const upload = gate("upload");
  await app.enqueue(draft, [photo()]);
  await upload.arrived;
  const discarded = app.discard(record().clientRef);
  upload.release();
  await discarded;
  await settle(app);
  assert.ok(!world.calls.includes("publish"));
  assertNothingLeft();
});

test("descartar con la publicación en vuelo: se borra de la base", async () => {
  const app = await open();
  const call = gate("publish");
  await app.enqueue(draft, [photo()]);
  await call.arrived;
  const discarded = app.discard(record().clientRef);
  call.release();
  await discarded;
  await settle(app);
  assert.strictEqual(world.reports.length, 0);
  assert.strictEqual(app.useOutbox().notice, "deleted");
  assertNothingLeft();
});

test("confirmar el descarte cuando ya se publicó (hoja abierta): se borra, aun sin señal", async () => {
  const app = await open();
  const call = gate("publish");
  await app.enqueue(draft, [photo()]);
  await call.arrived;
  const { clientRef } = record();
  call.release();
  await settle(app);
  assert.strictEqual(world.reports.length, 1);

  world.online = false;
  await app.discard(clientRef);
  const again = await open();
  connect();
  await settle(again);
  assert.strictEqual(world.reports.length, 0);
  assertNothingLeft();
});

test("cierre forzado durante el borrado: al reabrir se termina", async () => {
  const app = await open();
  loseResponse();
  await publish(app);
  world.replies.clear();
  const dying = gate("delete"); // la app muere esperando
  const { clientRef } = record();
  void app.discard(clientRef);
  while (!world.calls.includes("delete")) await new Promise((resolve) => setImmediate(resolve));

  const again = await open();
  await settle(again);
  assert.strictEqual(world.reports.length, 0);
  assertNothingLeft();
  dying.release(); // solo para no dejar su temporizador vivo
});

/** Repite "matar la app" después de cada escritura de `from` en adelante y reabre. */
async function afterEveryCrash(snapshots, expected) {
  assert.ok(snapshots.length > 1);
  for (const [index, at] of snapshots.entries()) {
    reset();
    Object.assign(world, at);
    const app = await open();
    app.send();
    await settle(app);
    assert.strictEqual(world.reports.length, expected, `muerte tras la escritura ${index}`);
    assert.strictEqual(record(), null, `muerte tras la escritura ${index}`);
  }
}

test("muerte de la app en cada escritura al publicar: un solo aviso", async () => {
  const app = await open();
  const snapshots = [];
  world.onWrite = () => world.storage.has(RECORD_KEY) && snapshots.push(snapshot());
  await publish(app);
  await afterEveryCrash(snapshots, 1);
});

test("muerte de la app en cada escritura tras descartar: ningún aviso", async () => {
  const app = await open();
  const snapshots = [];
  world.onWrite = () => record()?.discarding && snapshots.push(snapshot());
  const call = gate("publish");
  await app.enqueue(draft, [photo()]);
  await call.arrived;
  const discarded = app.discard(record().clientRef);
  // La marca se escribe sin esperar a la red.
  while (!record().discarding) await new Promise((resolve) => setImmediate(resolve));
  call.release();
  await discarded;
  await settle(app);
  snapshots.push(snapshot());
  await afterEveryCrash(snapshots, 0);
});

test("si guardar falla, reintentar funciona", async () => {
  const app = await open();
  const temp = photo();
  world.failWrite = true;
  await assert.rejects(app.enqueue(draft, [temp]));
  world.failWrite = false;
  assert.strictEqual(await app.enqueue(draft, [temp]), true);
  await settle(app);
  assert.strictEqual(world.reports.length, 1);
  assert.ok(!world.files.has(temp));
});

test("si guardar una corrección falla, la foto anterior sigue y se puede reintentar", async () => {
  const app = await open();
  world.replies.set("publish", () => new Response('{"code":"KR004"}', { status: 400 }));
  await publish(app, "vieja");
  world.replies.clear();
  const before = record();
  const temp = photo("corregida");
  world.failWrite = true;
  await assert.rejects(app.enqueue(draft, [temp], before.clientRef));
  world.failWrite = false;
  assert.deepStrictEqual(savedPhotos(), [`file:///doc/pendiente/${before.photos[0].file}`]);
  assert.strictEqual(world.files.get(savedPhotos()[0]), "jpeg vieja");

  const sentBytes = [];
  const upload = gate("upload");
  assert.strictEqual(await app.enqueue(draft, [temp], before.clientRef), true);
  await upload.arrived;
  sentBytes.push(world.files.get(`file:///doc/pendiente/${record().photos[0].file}`));
  upload.release();
  await settle(app);
  assert.deepStrictEqual(sentBytes, ["jpeg corregida"]);
  assert.strictEqual(world.reports[0].clientRef, before.clientRef);
});

for (const [name, reply] of [
  ["204", () => new Response(null, { status: 204 })],
  ["200 vacío", () => new Response("", { status: 200 })],
]) {
  test(`un ${name} de publish_report no cuenta como publicado`, async () => {
    const app = await open();
    world.replies.set("publish", reply);
    await publish(app);
    assert.strictEqual(record()?.problem, "later");
    world.replies.clear();
    await app.send(true);
    assert.strictEqual(world.reports.length, 1);
    assertNothingLeft();
  });
}

test("con un pendiente, una segunda pantalla no lo reemplaza", async () => {
  const app = await open();
  world.online = false;
  const results = await Promise.all([app.enqueue(draft, [photo("una")]), app.enqueue(draft, [photo("otra")])]);
  await settle(app);
  assert.deepStrictEqual(results, [true, false]);
  assert.strictEqual(world.files.get(savedPhotos()[0]), "jpeg una");
});

test("sin registro, la carpeta de fotos se vacía al abrir", async () => {
  world.dirs.add("file:///doc/pendiente/");
  world.files.set("file:///doc/pendiente/suelta.jpg", "foto");
  await open();
  assert.deepStrictEqual(savedPhotos(), []);
});

test("si no se puede leer el disco no se pisa el pendiente, y se vuelve a intentar", async () => {
  const first = await open();
  world.online = false;
  await publish(first, "primera");
  const saved = world.storage.get(RECORD_KEY);

  world.failRead = true;
  const app = await open();
  await assert.rejects(app.enqueue(draft, [photo("segunda")]));
  assert.strictEqual(world.storage.get(RECORD_KEY), saved);
  assert.strictEqual(savedPhotos().length, 1);

  world.failRead = false;
  connect();
  await settle(app);
  assert.strictEqual(world.reports.length, 1);
  assertNothingLeft();
});

test("descartar algo intentado con otra identidad no afirma que no se publicó", async () => {
  const app = await open();
  loseResponse();
  await publish(app);
  world.replies.clear();
  await app.supabase.auth.signOut({ scope: "local" });
  await app.ensureSession();
  await app.discard(record().clientRef);
  await settle(app);
  assert.strictEqual(app.useOutbox().notice, "unconfirmed");
  assertNothingLeft();
});

test("descartar con un token que la base rechaza: lo renueva y borra", async () => {
  const app = await open();
  loseResponse();
  await publish(app);
  world.replies.clear();
  world.replies.set("delete", (serve) => {
    if (world.calls.includes("refresh")) return serve();
    return new Response('{"code":"PGRST303","message":"JWT expired"}', { status: 401 });
  });
  await app.discard(record().clientRef);
  await settle(app);
  assert.strictEqual(world.reports.length, 0);
  assertNothingLeft();
});

test("bad_jwt al publicar: renueva y publica con la misma identidad", async () => {
  const app = await open();
  const id = await app.ensureSession();
  let rejected = false;
  world.replies.set("publish", (serve) => {
    if (rejected) return serve();
    rejected = true;
    return new Response('{"code":"bad_jwt","message":"invalid JWT"}', { status: 401 });
  });
  await publish(app);
  assert.strictEqual(world.reports.length, 1);
  assert.strictEqual(world.reports[0].author, id);
  assertNothingLeft();
});
