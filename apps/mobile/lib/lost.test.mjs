// Cola de "Perdí a mi perrito": varias fotos y cuenta obligatoria.
import assert from "node:assert";
import { beforeEach, test } from "node:test";

import { CODE, connect, gate, MARK_KEY, reset, SESSION_KEY, world } from "./testing/fakes.mjs";
import { draft, lost, open, photo, record, savedPhotos, settle, storedSession } from "./testing/app.mjs";

beforeEach(() => reset());

const TO = "vecina@example.com";
const calls = (name) => world.calls.filter((call) => call === name).length;
const photos = (n) => Array.from({ length: n }, (_, i) => photo(`foto-${i + 1}`));

/** La app abierta con cuenta. */
async function withAccount() {
  const app = await open();
  assert.strictEqual(await app.verifyCode(await app.requestCode(TO), CODE), "ok");
  await settle(app);
  return { app, id: storedSession().user.id };
}

async function publish(app, uris = photos(5)) {
  assert.strictEqual(await app.enqueue(lost, uris), true);
  await settle(app);
}

/** El n-ésimo llamado a `route` falla como un corte de red. */
function cutOn(route, n) {
  let seen = 0;
  world.replies.set(route, (serve) => {
    if (++seen === n) throw new TypeError("Network request failed");
    return serve();
  });
}

const bytesOf = (app) => record().photos.map((p) => world.files.get(app.photoFile(p.file).uri));

function assertNothingLeft() {
  assert.strictEqual(record(), null);
  assert.deepStrictEqual(savedPhotos(), []);
}

test("publica las fotos en su orden y no deja nada en el teléfono", async () => {
  const { app } = await withAccount();
  const uploaded = [];
  world.replies.set("upload", (serve) => {
    uploaded.push(bytesOf(app)[uploaded.length]);
    return serve();
  });
  await publish(app, [photo("c"), photo("a"), photo("b")]);
  assert.deepStrictEqual(uploaded, ["jpeg c", "jpeg a", "jpeg b"]);
  assert.deepStrictEqual(world.reports[0].paths, world.uploads);
  assert.strictEqual(app.useOutbox().notice, "sentLost");
  assertNothingLeft();
});

for (const cut of [1, 2, 3, 4, 5]) {
  test(`corte al subir la foto ${cut}: no publica a medias ni vuelve a subir las anteriores`, async () => {
    const { app } = await withAccount();
    cutOn("upload", cut);
    await publish(app);
    assert.strictEqual(record().problem, "later");
    assert.deepStrictEqual(record().photos.map((p) => p.uploaded), [1, 2, 3, 4, 5].map((n) => n < cut));
    assert.strictEqual(world.reports.length, 0);
    assert.strictEqual(calls("publish"), 0);

    const paths = record().photos.map((p) => p.path);
    const again = await open();
    await settle(again);
    assert.strictEqual(world.reports.length, 1);
    // Cada foto se guardó una sola vez, con la ruta que ya tenía.
    assert.strictEqual(world.uploads.length, 5);
    assert.deepStrictEqual(world.reports[0].paths.slice(0, cut), paths.slice(0, cut));
    assert.strictEqual(calls("upload"), 6);
    assertNothingLeft();
  });
}

test("corte justo después de guardarse una foto: el reintento no la duplica", async () => {
  const { app } = await withAccount();
  let lose = true;
  world.replies.set("upload", (serve) => {
    const response = serve();
    if (lose) {
      lose = false;
      throw new TypeError("Network request failed");
    }
    return response;
  });
  await publish(app, photos(2));
  assert.strictEqual(record().photos[0].uploaded, false);
  await app.send();
  assert.strictEqual(world.uploads.length, 2);
  assert.strictEqual(world.reports.length, 1);
  assertNothingLeft();
});

test("respuesta perdida al publicar: un solo aviso y sin resubir", async () => {
  const { app, id } = await withAccount();
  world.replies.set("publish", (serve) => {
    serve();
    throw new TypeError("Network request failed");
  });
  await publish(app);
  assert.deepStrictEqual(record().triedBy, [id]);
  world.replies.clear();
  await app.send();
  assert.strictEqual(world.reports.length, 1);
  assert.strictEqual(calls("upload"), 5);
  assertNothingLeft();
});

test("foto rechazada (KR003): se suben todas con nombre nuevo, una vez más", async () => {
  const { app } = await withAccount();
  // La limpieza de 24 h borró la primera que había subido.
  cutOn("upload", 3);
  await publish(app);
  world.replies.clear();
  const [first] = record().photos.map((p) => p.path);
  world.objects.delete(first);
  await app.send();
  assert.strictEqual(world.reports.length, 1);
  assert.strictEqual(world.reports[0].paths.includes(first), false);
  assert.strictEqual(calls("publish"), 2);
  assertNothingLeft();
});

test("KR003 que no se arregla: queda para corregir, sin bucle", async () => {
  const { app } = await withAccount();
  world.replies.set("publish", () => new Response('{"code":"KR003"}', { status: 400 }));
  await publish(app);
  assert.strictEqual(record().problem, "fix");
  assert.strictEqual(calls("publish"), 2);
  assert.strictEqual(savedPhotos().length, 5);
});

test("descartar con subidas a medias y sin señal libera la cola al momento", async () => {
  const { app } = await withAccount();
  cutOn("upload", 4);
  await publish(app);
  world.online = false;
  const before = world.calls.length;
  await app.discard(record().clientRef);
  await settle(app);
  // Las subidas las borra la limpieza de 24 h: no hay nada que esperar.
  assert.strictEqual(world.calls.length, before);
  assert.strictEqual(app.useOutbox().notice, null);
  assertNothingLeft();
});

/** La cuenta A intenta publicar sin respuesta, su sesión se cierra y entra la cuenta B. */
async function triedThenOtherAccount() {
  const { app, id } = await withAccount();
  world.replies.set("publish", (serve) => {
    serve();
    throw new TypeError("Network request failed");
  });
  await publish(app, photos(1));
  world.replies.clear();
  world.storage.delete(SESSION_KEY);
  const again = await open();
  await settle(again);
  return { app: again, id };
}

async function enterAsOther(app) {
  assert.strictEqual(await app.verifyCode(await app.requestCode("otra@example.com"), CODE), "ok");
  await settle(app);
}

for (const [what, route, reply] of [
  ["la subida falla", "upload", () => new Response("{}", { status: 500 })],
  ["la base la rechaza", "publish", () => new Response('{"code":"KR001"}', { status: 400 })],
]) {
  test(`descartar con otra cuenta, cuando ${what}, avisa que el aviso puede seguir publicado`, async () => {
    const { app, id } = await triedThenOtherAccount();
    world.replies.set(route, reply);
    await enterAsOther(app);
    assert.deepStrictEqual(record().triedBy, [id]);
    await app.discard(record().clientRef);
    await settle(app);
    assert.strictEqual(app.useOutbox().notice, "unconfirmed");
    assertNothingLeft();
  });
}

test("identidad nueva con fotos ya subidas por la anterior: se suben de nuevo todas como propias", async () => {
  const { app, id } = await withAccount();
  cutOn("upload", 4);
  await publish(app);
  world.replies.clear();
  world.storage.delete(SESSION_KEY);
  const again = await open();
  await settle(again);
  await enterAsOther(again);
  const [report] = world.reports;
  assert.notStrictEqual(report.author, id);
  assert.strictEqual(report.paths.every((path) => path.startsWith(`${report.author}/`)), true);
  assert.strictEqual(world.uploads.length, 3 + 5);
  assertNothingLeft();
});

/** Un perdido guardado sin señal, y después la sesión de la cuenta se cierra sola. */
async function closedWithLost() {
  const { app, id } = await withAccount();
  world.online = false;
  await publish(app, photos(2));
  world.storage.delete(SESSION_KEY);
  const again = await open();
  connect();
  await settle(again);
  return { app: again, id };
}

test("sesión de cuenta cerrada: el perdido espera, sin crear una anónima", async () => {
  const { app } = await closedWithLost();
  assert.strictEqual(record().problem, "account");
  assert.strictEqual(calls("signup"), 0);
  assert.strictEqual(calls("upload"), 1); // el intento sin señal
});

test("seguir sin cuenta con un perdido en cola: sigue guardado, y al entrar se publica", async () => {
  const { app, id } = await closedWithLost();
  await app.continueWithoutAccount();
  await settle(app);
  assert.strictEqual(world.storage.get(MARK_KEY), undefined);
  assert.strictEqual(record().problem, "account");
  assert.strictEqual(calls("signup"), 0);
  assert.strictEqual(world.reports.length, 0);

  assert.strictEqual(await app.verifyCode(await app.requestCode(TO), CODE), "ok");
  await settle(app);
  assert.strictEqual(world.reports.length, 1);
  assert.strictEqual(world.reports[0].author, id);
  assertNothingLeft();
});

test("respuesta perdida al vincular: al volver a pedir el código, el perdido en cola sale", async () => {
  const app = await open();
  const id = await app.ensureSession();
  await publish(app);
  assert.strictEqual(record().problem, "account");
  world.emails.set(TO, id);
  assert.strictEqual(await app.requestCode(TO), "done");
  await settle(app);
  assert.strictEqual(world.reports.length, 1);
  assertNothingLeft();
});

test("un perdido en cola no impide pasar de una sesión anónima a una cuenta que ya existe", async () => {
  const { app } = await closedWithLost();
  await app.continueWithoutAccount();
  await settle(app);
  await app.ensureSession();
  world.emails.set("otra@example.com", "user-vieja");
  assert.strictEqual(await app.requestCode("otra@example.com"), "exists");
  assert.strictEqual(await app.verifyCode(await app.signInCode("otra@example.com"), CODE), "ok");
  await settle(app);
  assert.strictEqual(world.reports[0].author, "user-vieja");
  assertNothingLeft();
});

test("de una cuenta a otra, un perdido en cola sí lo impide", async () => {
  const { app, id } = await withAccount();
  world.replies.set("upload", () => new Response("{}", { status: 500 }));
  await publish(app);
  const request = await app.signInCode("otra@example.com");
  assert.strictEqual(await app.verifyCode(request, CODE), "pending");
  assert.strictEqual(storedSession().user.id, id);
  world.replies.clear();
  await app.send();
  await settle(app);
  assert.strictEqual(world.reports[0].author, id);
});

test("un avistamiento en cola sí lo impide", async () => {
  const app = await open();
  const id = await app.ensureSession();
  world.online = false;
  await app.enqueue(draft, [photo()]);
  await settle(app);
  world.online = true;
  world.emails.set(TO, "user-vieja");
  world.replies.set("publish", () => new Response("{}", { status: 500 }));
  assert.strictEqual(await app.verifyCode(await app.signInCode(TO), CODE), "pending");
  assert.strictEqual(storedSession().user.id, id);
  await settle(app);
});

test("descartar un perdido con la sesión cerrada no necesita red ni afirma que se publicó", async () => {
  const { app } = await closedWithLost();
  await app.discard(record().clientRef);
  await settle(app);
  assert.strictEqual(app.useOutbox().notice, null);
  assertNothingLeft();
});

test("cerrar sesión con un perdido en cola se bloquea", async () => {
  const { app } = await withAccount();
  cutOn("upload", 1);
  await publish(app);
  world.replies.set("upload", () => new Response("{}", { status: 500 }));
  assert.strictEqual(await app.signOut(), "pending");
  await settle(app);
});

test("corregir un perdido reordena sin volver a copiar y borra la foto quitada", async () => {
  const { app } = await withAccount();
  world.replies.set("publish", () => new Response('{"code":"KR004"}', { status: 400 }));
  await publish(app, [photo("a"), photo("b"), photo("c")]);
  const before = record();
  assert.strictEqual(before.problem, "fix");
  const uri = (i) => app.photoFile(before.photos[i].file).uri;
  world.replies.clear();
  world.online = false;
  assert.strictEqual(await app.enqueue(lost, [uri(2), uri(0), photo("d")], before.clientRef), true);
  await settle(app);
  assert.deepStrictEqual(bytesOf(app), ["jpeg c", "jpeg a", "jpeg d"]);
  assert.strictEqual(record().photos[0].file, before.photos[2].file);
  assert.strictEqual(savedPhotos().length, 3);
});

test("si guardar un perdido falla, no quedan copias sueltas y se puede reintentar", async () => {
  const { app } = await withAccount();
  const temps = photos(3);
  world.failWrite = true;
  await assert.rejects(app.enqueue(lost, temps));
  assert.deepStrictEqual(savedPhotos(), []);
  assert.strictEqual(temps.every((uri) => world.files.has(uri)), true);
  world.failWrite = false;
  await publish(app, temps);
  assert.strictEqual(world.reports.length, 1);
});

test("con un avistamiento pendiente, un perdido no lo reemplaza", async () => {
  const { app } = await withAccount();
  world.online = false;
  await app.enqueue(draft, [photo("visto")]);
  await settle(app);
  assert.strictEqual(await app.enqueue(lost, photos(1)), false);
  assert.strictEqual(await app.enqueue(lost, photos(1), record().clientRef), false);
  assert.strictEqual(record().kind, "sighted");
});

test("con la sesión guardada vencida y sin señal se sabe que había cuenta", async () => {
  await withAccount();
  const saved = storedSession();
  world.storage.set(SESSION_KEY, JSON.stringify({ ...saved, expires_at: 1 }));
  // Sin renovar: el reloj avanza para que auth-js no espere sus reintentos de verdad.
  world.replies.set("refresh", () => {
    world.clock += 60_000;
    throw new TypeError("Network request failed");
  });
  const app = await open();
  await app.readAccount();
  assert.deepStrictEqual(app.useAccount(), { status: "offline", hadAccount: true });
});

test("antes de que Auth conteste ya se sabe que el teléfono recuerda una cuenta", async () => {
  await withAccount();
  world.storage.set(SESSION_KEY, JSON.stringify({ ...storedSession(), expires_at: 1 }));
  const refresh = gate("refresh");
  const app = await open();
  const reading = app.readAccount();
  await refresh.arrived;
  await settle(app);
  assert.deepStrictEqual(app.useAccount(), { status: "loading", hadAccount: true });
  assert.strictEqual(app.canWrite(app.useAccount()), true);
  world.replies.set("refresh", () => {
    world.clock += 60_000;
    throw new TypeError("Network request failed");
  });
  world.online = false;
  refresh.release();
  await reading;
});

test("sin cuenta no se abre el formulario mientras carga, ni con la sesión cerrada o sin cuenta", async () => {
  const { canWrite } = await open();
  for (const account of [{ status: "loading" }, { status: "loading", hadAccount: false }, { status: "guest" }, { status: "closed" }, { status: "offline", hadAccount: false }]) {
    assert.strictEqual(canWrite(account), false, account.status);
  }
  assert.strictEqual(canWrite({ status: "offline", hadAccount: true }), true);
});
