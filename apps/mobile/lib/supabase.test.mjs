import assert from "node:assert";
import { beforeEach, mock, test } from "node:test";

import { gate, reset, session, SESSION_KEY, world } from "./testing/fakes.mjs";
import { open, storedSession } from "./testing/app.mjs";

beforeEach(() => reset());

/** Una sesión con el token vencido: al abrir la app, auth-js intenta renovarla. */
const expired = () => world.storage.set(SESSION_KEY, JSON.stringify(session("user-viejo", -60)));
const refreshReply = (status, body) =>
  world.replies.set("refresh", () => {
    world.clock += 60_000;
    return new Response(body, { status });
  });

for (const [status, body] of [
  [429, '{"code":"over_request_rate_limit"}'],
  [540, "Project paused"],
  [402, '{"code":402,"error_code":"restricted"}'],
  [403, "<html>portal</html>"],
  [200, '{"ok":true}'],
]) {
  test(`renovar y recibir ${status} no borra la identidad anónima`, async () => {
    expired();
    refreshReply(status, body);
    const app = await open();
    await assert.rejects(app.ensureSession());
    assert.strictEqual(storedSession()?.user.id, "user-viejo");
    assert.ok(!world.calls.includes("signup"));
  });
}

test("un refresh_token_not_found sí suelta la sesión y nace otra", async () => {
  expired();
  refreshReply(400, '{"code":400,"error_code":"refresh_token_not_found","msg":"Invalid Refresh Token"}');
  const app = await open();
  assert.strictEqual(await app.ensureSession(), "user-1");
  assert.strictEqual(storedSession().user.id, "user-1");
});

test("un inicio de sesión colgado vence y después se puede entrar", { timeout: 5_000 }, async (t) => {
  const app = await open();
  const hung = gate("signup");
  mock.timers.enable({ apis: ["setTimeout"] });
  t.after(() => mock.timers.reset());
  const first = app.ensureSession();
  await hung.arrived;
  mock.timers.tick(15_000);
  await assert.rejects(first);
  mock.timers.reset();
  assert.match(await app.ensureSession(), /^user-/);
});

test("buscar no espera a la sesión ni la manda", { timeout: 5_000 }, async () => {
  expired();
  const hung = gate("refresh");
  const app = await open();
  const { error } = await app.reader.rpc("search_reports", { center_lat: 0, center_lng: 0, radius_m: 1000 });
  assert.strictEqual(error, null);
  assert.ok(!world.tokens.at(-1).includes("token:"));
  hung.release();
});
