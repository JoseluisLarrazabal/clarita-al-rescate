import assert from "node:assert";
import { beforeEach, test } from "node:test";

import { CODE, connect, foreground, reset, world } from "./testing/fakes.mjs";
import { draft, open, photo, record, settle, storedSession } from "./testing/app.mjs";

beforeEach(() => reset());

const calls = (name) => world.calls.filter((call) => call === name).length;
const userId = () => storedSession().user.id;

/** La app con un avistamiento ya publicado sin cuenta. */
async function published() {
  const app = await open();
  await app.enqueue(draft, [photo()]);
  await settle(app);
  const [report] = await app.fetchMine(userId());
  return { app, report };
}

/** Publicado allá, pero sin la respuesta: el envío sigue en la cola y se reintentaría. */
async function answerLost() {
  const app = await open();
  world.replies.set("publish", (serve) => {
    serve();
    throw new TypeError("Network request failed");
  });
  await app.enqueue(draft, [photo()]);
  await settle(app);
  world.replies.clear();
  assert.strictEqual(world.reports.length, 1);
  assert.ok(record());
  const [report] = await app.fetchMine(userId());
  return { app, report };
}

test("lo publicado sin cuenta se lee con esa sesión, y mirar no crea ninguna", async () => {
  await open();
  assert.strictEqual(storedSession(), null);
  assert.strictEqual(calls("signup"), 0);
  const { app, report } = await published();
  assert.strictEqual(report.id, world.reports[0].id);
  assert.deepStrictEqual(await app.fetchMine("otra-persona"), []);
});

test("publicar refresca Cerca y Mis avisos", async () => {
  await published();
  assert.ok(world.invalidated.includes("reports"));
  assert.ok(world.invalidated.includes("mine"));
});

test("borrar con el envío todavía en cola: no vuelve a publicarse", async () => {
  const { app, report } = await answerLost();
  await app.deleteReport(userId(), report);
  assert.strictEqual(world.reports.length, 0);
  assert.strictEqual(record(), null);

  foreground();
  await settle(app);
  assert.strictEqual(world.reports.length, 0);
});

test("borrar sin señal con el envío en cola: falla ahora, y al volver se borra sin republicar", async () => {
  const { app, report } = await answerLost();
  world.online = false;
  await assert.rejects(app.deleteReport(userId(), report), { status: 0 });
  assert.strictEqual(record().discarding, true);

  connect();
  await settle(app);
  assert.strictEqual(world.reports.length, 0);
  assert.strictEqual(record(), null);
});

test("borrar vuelve a leer: 0 filas devueltas vale si ya no está, y si sigue ahí no", async () => {
  const { app, report } = await published();
  // La base lo saca de la vista y contesta que no borró nada.
  world.replies.set("delete", () => new Response("[]", { status: 200 }));
  await assert.rejects(app.deleteReport(userId(), report), { code: "sin_cambios" });
  assert.strictEqual(world.reports.length, 1);

  world.replies.set("delete", () => {
    world.reports = [];
    return new Response("[]", { status: 200 });
  });
  app.queryClient.setQueryData(["mine", userId()], [report]);
  await app.deleteReport(userId(), report);
  assert.deepStrictEqual(app.queryClient.getQueryData(["mine", userId()]), []);
});

test("cambiar de estado: una escritura sin filas o el cupo lleno no pasan por hechos", async () => {
  const { app, report } = await published();
  await app.setStatus(report.id, "closed");
  assert.strictEqual(world.reports[0].status, "closed");

  world.replies.set("patch", () => new Response('{"code":"KR001","message":"too many"}', { status: 400 }));
  await assert.rejects(app.setStatus(report.id, "active"), { code: "KR001" });

  world.replies.set("patch", () => new Response("[]", { status: 200 }));
  await assert.rejects(app.setStatus(report.id, "active"), { code: "sin_cambios" });
});

test("editar escribe solo lo que cambió, y crea los atributos si no había", async () => {
  const { app, report } = await published();
  await app.saveEdit(report, { report: { name: "Toby" }, attributes: { size: "small" } });
  assert.deepStrictEqual(world.writes, [
    { table: "reports", name: "Toby" },
    { table: "report_attributes", method: "POST", report_id: report.id, size: "small" },
  ]);
});

test("al entrar a una cuenta que ya existía, lo de la sesión anónima sale de la caché", async () => {
  world.emails.set("vecina@example.com", "user-vieja");
  const { app, report } = await published();
  app.useAccount();
  await app.readAccount();
  const anonymous = userId();
  assert.deepStrictEqual(app.useAccount(), { status: "guest", id: anonymous });
  app.queryClient.setQueryData(["mine", anonymous], [report]);

  const request = await app.signInCode("vecina@example.com");
  assert.strictEqual(await app.verifyCode(request, CODE), "ok");
  await app.readAccount();
  assert.strictEqual(app.queryClient.getQueryData(["mine", anonymous]), undefined);

  app.queryClient.setQueryData(["mine", "user-vieja"], [report]);
  assert.strictEqual(await app.signOut(), "ok");
  assert.strictEqual(app.queryClient.getQueryData(["mine", "user-vieja"]), undefined);
});

/** Contesta 401 (token que la base ya no acepta) las primeras `times` veces. */
function rejectToken(route, times = 1) {
  world.replies.set(route, (serve) =>
    times-- > 0 ? new Response('{"code":"PGRST301","message":"JWT expired"}', { status: 401 }) : serve(),
  );
}

test("un 401 renueva la sesión una vez y repite, sin crear otra", async () => {
  const { app, report } = await published();
  const before = [calls("signup"), calls("refresh")];
  rejectToken("patch");
  await app.setStatus(report.id, "closed");
  assert.strictEqual(world.reports[0].status, "closed");
  rejectToken("mine");
  assert.strictEqual((await app.fetchMine(userId())).length, 1);
  assert.deepStrictEqual([calls("signup"), calls("refresh")], [before[0], before[1] + 2]);

  const patches = calls("patch");
  rejectToken("patch", Infinity);
  await assert.rejects(app.setStatus(report.id, "active"), { code: "PGRST301", status: 401 });
  assert.strictEqual(calls("patch"), patches + 2);
});

test("si la renovación da la sesión por muerta, falla sin repetir ni crear una anónima", async () => {
  const { app, report } = await published();
  const before = [calls("signup"), calls("patch")];
  rejectToken("patch", Infinity);
  world.replies.set("refresh", () => new Response('{"code":400,"error_code":"refresh_token_not_found","msg":"no"}', { status: 400 }));
  await assert.rejects(app.setStatus(report.id, "closed"), { code: "PGRST301" });
  await settle(app);
  assert.deepStrictEqual([calls("signup"), calls("patch")], [before[0], before[1] + 1]);
  assert.strictEqual(storedSession(), null);
});

/** true si `promise` termina sin que nada más avance. */
const settles = (promise) =>
  Promise.race([promise.then(() => true), new Promise((resolve) => setTimeout(resolve, 500, false))]);

test("guardar y cambiar de estado no esperan la relectura, y lo confirmado se ve ya", async () => {
  const { app, report } = await published();
  const key = ["mine", userId()];
  app.queryClient.setQueryData(key, [report]);
  world.holdRefresh = new Promise(() => {});

  assert.ok(await settles(app.saveEdit(report, { report: { name: "Toby" }, attributes: { size: "small" } })));
  assert.ok(await settles(app.setStatus(report.id, "closed")));
  const [shown] = app.queryClient.getQueryData(key);
  assert.deepStrictEqual([shown.name, shown.status, shown.report_attributes.size], ["Toby", "closed", "small"]);
  assert.strictEqual(shown.report_attributes.sex, "unknown");
});

test("un guardado a medias muestra lo que entró, no espera la relectura y releer sigue pedido", async () => {
  const { app, report } = await published();
  const key = ["mine", userId()];
  app.queryClient.setQueryData(key, [report]);
  world.holdRefresh = new Promise(() => {});
  world.replies.set("attributes", () => new Response("{}", { status: 500 }));
  world.invalidated.length = 0;

  const failure = app.saveEdit(report, { report: { name: "Toby" }, attributes: { size: "small" } }).catch(() => {});
  assert.ok(await settles(failure));
  const [shown] = app.queryClient.getQueryData(key);
  assert.deepStrictEqual([shown.name, shown.report_attributes], ["Toby", null]);
  assert.ok(world.invalidated.includes("mine"));
});

test("tras un guardado que falló, salir pregunta aunque no haya cambios y no promete que quedó igual", async () => {
  const app = await open();
  const before = { name: "", description: "", question: "", size: null, sex: null, colors: [], hasCollar: null };
  assert.strictEqual(app.editExit(before, before, false).dirty, false);
  assert.strictEqual(app.editExit(before, { ...before, name: "Toby" }, false).message, "Tu aviso queda como estaba.");
  const failed = app.editExit(before, before, true);
  assert.strictEqual(failed.dirty, true);
  assert.doesNotMatch(failed.message, /como estaba/);
});

test("lo cargado sigue a la vista si la cuenta falla, pero nunca para otra persona ni tras salir", async () => {
  const { app, report } = await published();
  const account = (id) => ({ status: "account", id, email: "" });
  const seen = app.lastSeen(null, account("ana"), [report], report.id, 1);
  assert.deepStrictEqual(seen, { userId: "ana", report, updatedAt: 1 });
  assert.strictEqual(app.lastSeen(seen, account("ana"), [report], report.id, 1), seen);

  for (const status of ["offline", "closed", "loading"]) {
    assert.strictEqual(app.lastSeen(seen, { status }, undefined, report.id, 0), seen, status);
  }
  // La misma persona, todavía sin releer.
  assert.strictEqual(app.lastSeen(seen, account("ana"), undefined, report.id, 0), seen);
  // Otra persona, salida a propósito, o borrado.
  assert.strictEqual(app.lastSeen(seen, account("luis"), undefined, report.id, 0), null);
  assert.strictEqual(app.lastSeen(seen, account("luis"), [], report.id, 2), null);
  assert.strictEqual(app.lastSeen(seen, { status: "guest" }, undefined, report.id, 0), null);
  assert.strictEqual(app.lastSeen(seen, account("ana"), [], report.id, 2), null);
});
