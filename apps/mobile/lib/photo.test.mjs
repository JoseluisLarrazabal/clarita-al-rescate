import assert from "node:assert";
import { beforeEach, test } from "node:test";

import { reset, world } from "./testing/fakes.mjs";

const { discardTemp, pickPhotos } = await import("./photo.ts");

beforeEach(() => reset());

const original = "file:///cache/original-con-gps.jpg";
const pick = () => {
  world.picked = original;
  world.files.set(original, "jpeg con exif y gps");
  return pickPhotos("camera");
};

test("tras procesar queda solo la foto sin EXIF", async () => {
  const { uris, failed } = await pick();
  assert.strictEqual(failed, false);
  assert.deepStrictEqual([...world.files.keys()], uris);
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

const gallery = (...names) => {
  world.picked = names.map((name) => `file:///cache/${name}.jpg`);
  for (const uri of world.picked) world.files.set(uri, "jpeg con exif y gps");
};

test("varias fotos: en el orden elegido, ninguna con EXIF y sin pasarse del tope", async () => {
  gallery("a", "b", "c");
  const { uris } = await pickPhotos("library", 2);
  assert.strictEqual(uris.length, 2);
  assert.deepStrictEqual(world.options, { mediaTypes: ["images"], quality: 1, allowsMultipleSelection: true, selectionLimit: 2, orderedSelection: true });
  assert.deepStrictEqual([...world.files.keys()], uris);
});

test("si una falla, quedan las demás y ningún original", async () => {
  gallery("a", "rota", "c");
  const { uris, failed } = await pickPhotos("library", 5);
  assert.strictEqual(failed, true);
  assert.strictEqual(uris.length, 2);
  assert.deepStrictEqual([...world.files.keys()], uris);
});

test("cerrar la galería no devuelve nada", async () => {
  world.picked = null;
  assert.deepStrictEqual(await pickPhotos("library", 5), { uris: [], failed: false });
});

test("si el selector falla entero, las copias que ya hizo no quedan", async () => {
  world.files.set("file:///cache/ImagePicker/copiada.jpg", "jpeg con exif y gps");
  world.failPicker = true;
  await assert.rejects(pickPhotos("library", 5));
  assert.deepStrictEqual([...world.files.keys()], []);
});

test("al arrancar borra los originales que quedaron en la caché del selector, y nada más", async () => {
  world.files.set("file:///cache/ImagePicker/olvidada.jpg", "jpeg con exif y gps");
  world.files.set("file:///cache/otra.jpg", "otra");
  await import("./photo.ts?v=arranque");
  assert.deepStrictEqual([...world.files.keys()], ["file:///cache/otra.jpg"]);
});
