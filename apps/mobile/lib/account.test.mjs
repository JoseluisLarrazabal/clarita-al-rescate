import assert from "node:assert";
import { beforeEach, mock, test } from "node:test";

import { CODE, connect, gate, MARK_KEY, reset, SESSION_KEY, session, world } from "./testing/fakes.mjs";
import { draft, open, photo, record, settle, storedSession } from "./testing/app.mjs";

beforeEach(() => reset());

const TO = "vecina@example.com";
const WRONG = "00000000";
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
  await app.enqueue(draft, [photo()]);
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
  assert.strictEqual(await app.requestCode(TO), "done");
  assert.deepStrictEqual(stored(), { id, anonymous: false });
  assert.strictEqual(world.storage.get(REQUEST_KEY), undefined);
});

test("usuario anónimo borrado en el servidor: no queda trabado, pide el código de entrada", async () => {
  const { app, id } = await anonymous();
  world.replies.set("updateUser", () => new Response('{"error_code":"user_not_found"}', { status: 403 }));
  // Borrado el usuario, sus refresh tokens se van con él.
  world.replies.set("refresh", () => new Response('{"error_code":"refresh_token_not_found"}', { status: 400 }));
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
  const sending = app.enqueue(draft, [photo()]);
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

// --- Sesión de cuenta que se cierra sola ---

async function withAccount() {
  const app = await open();
  await app.verifyCode(await app.requestCode(TO), CODE);
  return { app, id: stored().id };
}
const status = async (app) => {
  await app.readAccount();
  return app.useAccount().status;
};
const answer = (body, code) => () =>
  new Response(JSON.stringify(body), { status: code, headers: { "content-type": "application/json" } });
/** Sin red al renovar; el reloj corre para que auth-js no reintente durante 30 s de verdad. */
const noSignalToRenew = () =>
  world.replies.set("refresh", () => {
    world.clock += 60_000;
    throw new TypeError("Network request failed");
  });

test("la sesión de la cuenta muere: el aviso espera y sale con la cuenta al volver a entrar", async () => {
  const { id } = await withAccount();
  world.clock += 3_600_000;
  world.replies.set("refresh", answer({ error_code: "refresh_token_not_found" }, 400));
  const app = await open();
  assert.strictEqual(await app.enqueue(draft, [photo()]), true);
  await settle(app);
  assert.strictEqual(storedSession(), null);
  assert.strictEqual(calls("signup"), 0);
  assert.ok(record());
  assert.strictEqual(await status(app), "closed");
  world.replies.clear();
  assert.strictEqual(await app.verifyCode(await app.requestCode(TO), CODE), "ok");
  await settle(app);
  assert.strictEqual(world.reports[0].author, id);
  assert.strictEqual(record(), null);
});

test("seguir sin cuenta: se quita la marca y el aviso sale como anónimo", async () => {
  await withAccount();
  world.storage.delete(SESSION_KEY);
  const app = await open();
  await app.enqueue(draft, [photo()]);
  await settle(app);
  assert.strictEqual(calls("signup"), 0);
  await app.continueWithoutAccount();
  await settle(app);
  assert.strictEqual(calls("signup"), 1);
  assert.strictEqual(world.reports.length, 1);
  assert.strictEqual(world.storage.get(MARK_KEY), undefined);
});

test("sin poder leer la marca no se crea la anónima", async () => {
  world.failMark = true;
  const app = await open();
  await assert.rejects(app.ensureSession());
  assert.strictEqual(calls("signup"), 0);
});

test("una cuenta guardada sin marca la recibe al leer la sesión", async () => {
  await withAccount();
  world.storage.delete(MARK_KEY);
  const app = await open();
  await app.ensureSession();
  assert.strictEqual(world.storage.get(MARK_KEY), "1");
  assert.ok(!world.storage.get(MARK_KEY).includes("@"));
});

test("cerrar sesión a pedido quita la marca: publicar después vuelve a ser anónimo", async () => {
  const { app } = await withAccount();
  assert.strictEqual(world.storage.get(MARK_KEY), "1");
  assert.strictEqual(await app.signOut(), "ok");
  assert.strictEqual(world.storage.get(MARK_KEY), undefined);
  assert.strictEqual(await status(app), "guest");
  await app.ensureSession();
  assert.strictEqual(calls("signup"), 1);
});

// --- Alta anónima tardía ---

const tick = async (ms) => {
  mock.timers.tick(ms);
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
};

/** El envío arranca, la sesión tarda 10 s en leerse y el envío se rinde a los 15 s. */
async function lateSignup(app) {
  let read;
  world.holdSession = new Promise((resolve) => (read = resolve));
  const held = gate("signup");
  mock.timers.enable({ apis: ["setTimeout"] });
  await app.enqueue(draft, [photo()]);
  await tick(0);
  await tick(10_000);
  return { held, read };
}

test("un alta anónima que sigue en vuelo no pisa la cuenta", async () => {
  const app = await open();
  const request = await app.requestCode(TO);
  const { held, read } = await lateSignup(app);
  read();
  await held.arrived;
  await tick(5_000);
  // El envío ya se rindió; el alta sigue en vuelo.
  assert.strictEqual(app.useOutbox().sending, false);
  let result;
  const verifying = app.verifyCode(request, CODE).then((value) => (result = value));
  await tick(0);
  assert.strictEqual(result, undefined);
  assert.strictEqual(calls("verify"), 0);
  held.release();
  await verifying;
  // La sesión nació mientras se esperaba: el código ya no corresponde y se pide otro.
  assert.strictEqual(result, "changed");
  mock.timers.reset();
  assert.strictEqual(await app.verifyCode(await app.requestCode(TO), CODE), "ok");
  await settle(app);
  assert.strictEqual(stored().anonymous, false);
});

test("si la sesión no termina de resolverse, no se sigue: vuelve a intentar", async () => {
  const app = await open();
  const request = await app.requestCode(TO);
  const { read } = await lateSignup(app);
  await tick(5_000);
  assert.strictEqual(app.useOutbox().sending, false);
  let failure;
  const verifying = app.verifyCode(request, CODE).catch((error) => (failure = error));
  await tick(0);
  await tick(30_000);
  await verifying;
  assert.strictEqual(app.problemOf(failure), "falla");
  assert.strictEqual(calls("verify"), 0);
  mock.timers.reset();
  world.gates.clear();
  read();
  await settle(app);
});

// --- Perfil ---

test("guardar el perfil no devuelve un WhatsApp borrado desde otro teléfono", async () => {
  const { app, id } = await withAccount();
  const shown = { display_name: "Ana", whatsapp: "+59171234567" };
  world.profiles.set(id, { display_name: "Ana", whatsapp: null });
  await app.saveProfile(id, app.profileChanges(shown, "Ana Q", "71234567"));
  assert.deepStrictEqual(world.profiles.get(id), { display_name: "Ana Q", whatsapp: null });

  const before = calls("profile");
  await app.saveProfile(id, app.profileChanges(shown, "Ana", "71234567"));
  assert.strictEqual(calls("profile"), before);

  assert.strictEqual(app.profileChanges(shown, "Ana", "-"), null);
  assert.deepStrictEqual(app.profileChanges(shown, "Ana", ""), { whatsapp: null });
});

// --- Disco, respuestas que fallan, sin señal ---

test("sin poder leer la cola, entrar a otra cuenta y salir lo dicen", async () => {
  await withAccount();
  world.failRead = true;
  let app = await open();
  await assert.rejects(app.signOut(), (error) => app.problemOf(error) === "disco");
  assert.ok(storedSession());

  reset();
  existing();
  world.failRead = true;
  app = await open();
  await app.ensureSession();
  const request = await app.signInCode(TO);
  await assert.rejects(app.verifyCode(request, CODE), (error) => app.problemOf(error) === "disco");
  assert.strictEqual(calls("verify"), 0);
});

test("el correo ya era suyo y no se pudo renovar: no se dice que salió un código", async () => {
  const { app, id } = await anonymous();
  world.emails.set(TO, id);
  world.replies.set("refresh", () => {
    world.clock += 60_000;
    return answer({}, 500)();
  });
  await assert.rejects(app.requestCode(TO));
  assert.strictEqual(world.storage.get(REQUEST_KEY), undefined);
});

test("el código pendiente se muestra sin esperar a la red", async () => {
  const { app } = await anonymous();
  await app.requestCode(TO);
  const again = await open();
  // El token ya venció y no hay red para renovarlo.
  world.storage.set(SESSION_KEY, JSON.stringify({ ...storedSession(), expires_at: 1 }));
  noSignalToRenew();
  world.calls.length = 0;
  assert.strictEqual((await again.pendingRequest()).email, TO);
  assert.strictEqual(calls("refresh"), 0);
});

test("al abrir la app se borra el correo de un código vencido", async () => {
  world.storage.set(REQUEST_KEY, JSON.stringify({ email: TO, kind: "signin", from: null, sentAt: 0 }));
  await open();
  assert.strictEqual(world.storage.get(REQUEST_KEY), undefined);
});

test("otro usuario registró el correo antes de verificar: pide otro código", async () => {
  const { app } = await anonymous();
  const request = await app.requestCode(TO);
  world.replies.set("verify", answer({ code: "23505", message: "duplicate" }, 500));
  await assert.rejects(app.verifyCode(request, CODE), (error) => app.problemOf(error) === "rechazado");
});

test("quién es: sin sesión es visitante, y con el token vencido y sin red no se sabe", async () => {
  let app = await open();
  assert.strictEqual(await status(app), "guest");
  await app.ensureSession();
  world.clock += 3_600_000;
  noSignalToRenew();
  app = await open();
  assert.strictEqual(await status(app), "offline");
  assert.ok(storedSession());
});

test("cerrar sesión sin red y con el token vencido sale al primer intento", async () => {
  const { app } = await withAccount();
  world.clock += 3_600_000;
  world.online = false;
  world.calls.length = 0;
  assert.strictEqual(await app.signOut(), "ok");
  assert.strictEqual(calls("refresh"), 1);
  assert.strictEqual(storedSession(), null);
  assert.strictEqual(world.storage.get(MARK_KEY), undefined);
});

// --- bad_jwt: el token no gusta, la sesión puede seguir viva ---

const rejectOnce = (route, status) => {
  let rejected = false;
  world.replies.set(route, (serve) => {
    if (rejected) return serve();
    rejected = true;
    return new Response('{"error_code":"bad_jwt","code":"bad_jwt"}', { status });
  });
};

test("bad_jwt al sumar el correo: renueva y reintenta sobre la misma sesión", async () => {
  const { app, id } = await anonymous();
  rejectOnce("updateUser", 403);
  const request = await app.requestCode(TO);
  assert.strictEqual(request.kind, "link");
  assert.strictEqual(stored().id, id);
  assert.strictEqual(calls("updateUser"), 2);
  assert.strictEqual(calls("logout"), 0);
});

test("bad_jwt y la renovación falla de forma pasajera: no se suelta la sesión", async () => {
  const { app, id } = await anonymous();
  rejectOnce("updateUser", 403);
  world.replies.set("refresh", () => {
    world.clock += 60_000;
    return answer({}, 500)();
  });
  await assert.rejects(app.requestCode(TO));
  assert.strictEqual(stored().id, id);
  assert.strictEqual(calls("otp"), 0);
});

// --- Sin señal mientras se cambia de identidad ---

test("sin respuesta al verificar dice que no hay señal, no que la cola está ocupada", async () => {
  const app = await open();
  const request = await app.requestCode(TO);
  const held = gate("verify");
  mock.timers.enable({ apis: ["setTimeout"] });
  let failure;
  const verifying = app.verifyCode(request, CODE).catch((error) => (failure = error));
  await held.arrived;
  await tick(15_000);
  await verifying;
  mock.timers.reset();
  assert.strictEqual(app.problemOf(failure), "sinRed");
});

test("tras un guardado sin respuesta, lo intentado vuelve a ir y lo demás no", async () => {
  const { app, id } = await withAccount();
  const shown = { display_name: "Ana", whatsapp: "+59171234567" };
  world.profiles.set(id, { ...shown });
  world.replies.set("profile", (serve) => {
    serve();
    throw new TypeError("Network request failed");
  });
  const tried = app.profileChanges(shown, "Ana Q", "71234567");
  await assert.rejects(app.saveProfile(id, tried));
  world.replies.clear();
  // Se arrepiente del nombre; mientras tanto el número se borró desde otro teléfono.
  world.profiles.set(id, { display_name: "Ana Q", whatsapp: null });
  await app.saveProfile(id, app.profileChanges(shown, "Ana", "71234567", tried));
  assert.deepStrictEqual(world.profiles.get(id), { display_name: "Ana", whatsapp: null });
});
