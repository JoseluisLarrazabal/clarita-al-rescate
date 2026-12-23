import assert from "node:assert";
import { beforeEach, test } from "node:test";

import { reset, world } from "./testing/fakes.mjs";

const { discardTemp, pickPhoto } = await import("./photo.ts");

beforeEach(() => reset());

const original = "file:///cache/original-con-gps.jpg";
const pick = () => {
  world.picked = original;
  world.files.set(original, "jpeg con exif y gps");
  return pickPhoto("camera");
};

test("tras procesar queda solo la foto sin EXIF", async () => {
  const uri = await pick();
  assert.deepStrictEqual([...world.files.keys()], [uri]);
});

test("si el procesado falla, el original con EXIF también se borra", async () => {
  world.failRender = true;
  await assert.rejects(pick());
  assert.deepStrictEqual([...world.files.keys()], []);
});

test("no borra nada fuera de la caché", () => {
  world.files.set("file:///doc/pendiente/x.jpg", "foto");
  discardTemp("file:///doc/pendiente/x.jpg");
  assert.strictEqual(world.files.size, 1);
});
