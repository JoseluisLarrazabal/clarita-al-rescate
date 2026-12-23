import assert from "node:assert";
import { beforeEach, test } from "node:test";

import { CODE, connect, gate, reset, session, world } from "./testing/fakes.mjs";
import { draft, open, photo, record, settle, storedSession } from "./testing/app.mjs";

beforeEach(() => reset());

const TO = "vecina@example.com";
const WRONG = "000000";
const REQUEST_KEY = "clarita.entrar";

const claim = () => JSON.parse(Buffer.from(storedSession().access_token.split(".")[1], "base64url")).is_anonymous;
const stored = () => ({ id: storedSession()?.user.id, anonymous: storedSession() && claim() });
/** Una cuenta que ya existía antes de abrir la app. */
const existing = () => world.emails.set(TO, "user-vieja");
const offline = () => (world.online = false);
const calls = (name) => world.calls.filter((call) => call === name).length;

/** La app abierta con una sesión anónima. */
async function anonymous() {
  const app = await open();
  const id = await app.ensureSession();
  return { app, id };
}

// Los tests que dejan algo en la cola terminan con `settle`: al soltarla se reintenta y no debe seguir
// viva en el test siguiente.

/** Deja un aviso en la cola sin poder enviarlo. */
async function queued(app) {
  offline();
  await app.enqueue(draft, photo());
  await settle(app);
  connect();
  await settle(app);
}
const holdPublish = () => world.replies.set("publish", () => new Response("{}", { status: 500 }));

test("de anónima a cuenta: el mismo usuario, y el token ya no es anónimo", async () => {
  const { app, id } = await anonymous();
  const request = await app.requestCode(TO);
  assert.strictEqual(request.kind, "link");
  assert.deepStrictEqual(stored(), { id, anonymous: true });
  assert.strictEqual(await app.verifyCode(request, CODE), "ok");
  assert.deepStrictEqual(stored(), { id, anonymous: false });
  await app.saveProfile(id, { display_name: null, whatsapp: "+59171234567" });
  assert.strictEqual(world.profiles.get(id).whatsapp, "+59171234567");
  assert.strictEqual(world.storage.get(REQUEST_KEY), undefined);
});

test("sin sesión: el mismo flujo crea la cuenta", async () => {
  const app = await open();
  const request = await app.requestCode(TO);
  assert.strictEqual(request.kind, "signin");
  assert.strictEqual(storedSession(), null);
  assert.strictEqual(await app.verifyCode(request, CODE), "ok");
  assert.strictEqual(stored().anonymous, false);
  assert.strictEqual(calls("signup"), 0);
});

test("correo con cuenta: avisa antes, y la sesión anónima sigue hasta verificar", async () => {
  existing();
  const { app, id } = await anonymous();
  assert.strictEqual(await app.requestCode(TO), "exists");
  assert.strictEqual(calls("otp"), 0);
  const request = await app.signInCode(TO);
  assert.strictEqual(stored().id, id);
  assert.strictEqual(await app.verifyCode(request, CODE), "ok");
  assert.deepStrictEqual(stored(), { id: "user-vieja", anonymous: false });
});

for (const kind of ["link", "signin"]) {
  test(`código malo (${kind}): la sesión anónima no se toca y el bueno sirve después`, async () => {
    if (kind === "signin") existing();
    const { app, id } = await anonymous();
    const request = kind === "link" ? await app.requestCode(TO) : await app.signInCode(TO);
    await assert.rejects(app.verifyCode(request, WRONG), (error) => app.problemOf(error) === "codigo");
    assert.deepStrictEqual(stored(), { id, anonymous: true });
    assert.strictEqual(await app.verifyCode(request, CODE), "ok");
  });
}

test("sin red en cada paso: dice que no hay señal y no se pierde nada", async () => {
  const { app, id } = await anonymous();
  const noSignal = (error) => app.problemOf(error) === "sinRed";

  offline();
  await assert.rejects(app.requestCode(TO), noSignal);
  assert.strictEqual(world.storage.get(REQUEST_KEY), undefined);
  connect();
  const request = await app.requestCode(TO);

  offline();
  await assert.rejects(app.resendCode(request), noSignal);
  await assert.rejects(app.verifyCode(request, CODE), noSignal);
  assert.deepStrictEqual(stored(), { id, anonymous: true });
  connect();
  assert.strictEqual(await app.verifyCode(request, CODE), "ok");

  offline();
  await assert.rejects(app.fetchProfile(id), noSignal);
  await assert.rejects(app.saveProfile(id, { display_name: "Ana", whatsapp: null }), noSignal);
  assert.strictEqual(await app.signOut(), "ok");
  assert.strictEqual(storedSession(), null);
});

test("respuesta perdida al vincular: el código ya gastado igual deja la cuenta lista", async () => {
  const { app, id } = await anonymous();
  const request = await app.requestCode(TO);
  world.replies.set("verify", (serve) => {
    serve();
    throw new TypeError("Network request failed");
  });
  await assert.rejects(app.verifyCode(request, CODE));
  world.replies.clear();
  assert.strictEqual(await app.verifyCode(request, CODE), "ok");
  assert.deepStrictEqual(stored(), { id, anonymous: false });
});

test("respuesta perdida y se vuelve a pedir el código: queda con cuenta", async () => {
  const { app, id } = await anonymous();
  world.emails.set(TO, id);
  await app.requestCode(TO);
  assert.deepStrictEqual(stored(), { id, anonymous: false });
});

test("usuario anónimo borrado en el servidor: no queda trabado, pide el código de entrada", async () => {
  const { app, id } = await anonymous();
  world.replies.set("updateUser", () => new Response('{"error_code":"user_not_found"}', { status: 403 }));
  const request = await app.requestCode(TO);
  assert.strictEqual(request.kind, "signin");
  assert.strictEqual(await app.verifyCode(request, CODE), "ok");
  assert.notStrictEqual(stored().id, id);
});

test("token que sigue anónimo tras verificar: se renueva", async () => {
  const { app, id } = await anonymous();
  const request = await app.requestCode(TO);
  world.replies.set("verify", (serve) => {
    serve();
    return new Response(JSON.stringify(session(id, 3600, true)), { headers: { "content-type": "application/json" } });
  });
  assert.strictEqual(await app.verifyCode(request, CODE), "ok");
  assert.strictEqual(claim(), false);
});

test("token que no deja de ser anónimo: no se da por entrado", async () => {
  const { app, id } = await anonymous();
  const request = await app.requestCode(TO);
  const stale = () =>
    new Response(JSON.stringify(session(id, 3600, true)), { headers: { "content-type": "application/json" } });
  world.replies.set("verify", stale);
  world.replies.set("refresh", stale);
  await assert.rejects(app.verifyCode(request, CODE));
});

test("la base rechaza un token viejo al guardar: se renueva una vez y se guarda", async () => {
  const { app, id } = await anonymous();
  // El usuario ya es cuenta, pero el token guardado todavía dice anónimo.
  world.emails.set(TO, id);
  await app.saveProfile(id, { display_name: null, whatsapp: "+59171234567" });
  assert.strictEqual(world.profiles.get(id).whatsapp, "+59171234567");
  assert.strictEqual(calls("refresh"), 1);
});

test("con un aviso sin enviar no se entra a otra cuenta", async () => {
  existing();
  holdPublish();
  const { app, id } = await anonymous();
  await queued(app);
  assert.ok(record());
  const request = await app.signInCode(TO);
  assert.strictEqual(await app.verifyCode(request, CODE), "pending");
  assert.strictEqual(calls("verify"), 0);
  assert.strictEqual(stored().id, id);
  await settle(app);
});

test("con un aviso sin enviar sí se vincula el correo: es el mismo usuario", async () => {
  holdPublish();
  const { app, id } = await anonymous();
  await queued(app);
  const request = await app.requestCode(TO);
  assert.strictEqual(await app.verifyCode(request, CODE), "ok");
  assert.strictEqual(stored().id, id);
  assert.ok(record());
  await settle(app);
});

test("con un aviso sin enviar no se cierra la sesión", async () => {
  holdPublish();
  const app = await open();
  await app.verifyCode(await app.requestCode(TO), CODE);
  await queued(app);
  assert.strictEqual(await app.signOut(), "pending");
  assert.ok(storedSession());
  await settle(app);
});

test("mientras se cambia de identidad la cola no envía nada", async () => {
  const app = await open();
  const request = await app.requestCode(TO);
  const held = gate("verify");
  const verifying = app.verifyCode(request, CODE);
  await held.arrived;
  const sending = app.enqueue(draft, photo());
  await new Promise((resolve) => setTimeout(resolve, 20));
  // Sin esperar, aquí nacería una sesión anónima que pisaría la cuenta.
  assert.strictEqual(calls("signup"), 0);
  held.release();
  assert.strictEqual(await verifying, "ok");
  await sending;
  await settle(app);
  assert.strictEqual(world.reports[0].author, storedSession().user.id);
  assert.strictEqual(calls("signup"), 0);
});

test("si la identidad cambió desde que se pidió el código, se pide otro", async () => {
  existing();
  const app = await open();
  const request = await app.signInCode(TO);
  const id = await app.ensureSession();
  assert.strictEqual(await app.verifyCode(request, CODE), "changed");
  assert.strictEqual(stored().id, id);
  assert.strictEqual(await app.pendingRequest(), null);
});

test("el código pedido sobrevive a cerrar la app, mientras valga", async () => {
  const { app } = await anonymous();
  await app.requestCode(TO);
  const again = await open();
  assert.strictEqual((await again.pendingRequest()).email, TO);
  world.clock += 3_600_001;
  assert.strictEqual(await again.pendingRequest(), null);
  assert.strictEqual(world.storage.get(REQUEST_KEY), undefined);
});

test("cerrar sesión deja el teléfono sin sesión, sin perfil en caché y sin correo guardado", async () => {
  const app = await open();
  await app.verifyCode(await app.requestCode(TO), CODE);
  const { id } = stored();
  await app.saveProfile(id, { display_name: "Ana", whatsapp: "+59171234567" });
  assert.ok(app.queryClient.getQueryData(["profile", id]));
  world.storage.set(REQUEST_KEY, "{}");
  assert.strictEqual(await app.signOut(), "ok");
  assert.strictEqual(storedSession(), null);
  assert.strictEqual(app.queryClient.getQueryData(["profile", id]), undefined);
  assert.strictEqual(world.storage.get(REQUEST_KEY), undefined);
});

test("cada error tiene su texto", async () => {
  const app = await open();
  assert.strictEqual(app.problemOf({ code: "over_email_send_rate_limit", status: 429 }), "correos");
  assert.strictEqual(app.problemOf({ code: "over_request_rate_limit", status: 429 }), "intentos");
  assert.strictEqual(app.problemOf({ code: "validation_failed", status: 400 }), "correo");
  assert.strictEqual(app.problemOf({ code: "email_address_invalid", status: 400 }), "correo");
  assert.strictEqual(app.problemOf({ code: "unexpected_failure", status: 500 }), "falla");
  assert.strictEqual(app.email.safeParse(" Vecina@Example.com ").data, TO);
  assert.strictEqual(app.email.safeParse("vecina@").success, false);
});
