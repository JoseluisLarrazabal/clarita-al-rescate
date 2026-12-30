import { RECORD_KEY, SESSION_KEY, world } from "./fakes.mjs";

let boot = 0;

/** Abre la app de cero sobre el mismo "teléfono": módulos nuevos, mismo disco y mismo servidor. */
export async function open() {
  world.onForeground = [];
  world.onOnline = [];
  const v = ++boot;
  const outbox = await import(`../outbox.ts?v=${v}`);
  const { supabase, reader, ensureSession } = await import(`../supabase.ts?v=${v}`);
  const account = await import(`../account.ts?v=${v}`);
  const mine = await import(`../mine.ts?v=${v}`);
  const contact = await import(`../contact.ts?v=${v}`);
  const { queryClient } = await import(`../query.ts?v=${v}`);
  await settle(outbox);
  return { ...outbox, ...account, ...mine, ...contact, supabase, reader, ensureSession, queryClient };
}

/** Espera a que no quede nada en marcha. */
export async function settle(outbox) {
  for (let quiet = 0; quiet < 3; ) {
    await new Promise((resolve) => setImmediate(resolve));
    const { ready, sending } = outbox.useOutbox();
    quiet = ready && !sending ? quiet + 1 : 0;
  }
}

export const record = () => JSON.parse(world.storage.get(RECORD_KEY) ?? "null");
export const storedSession = () => JSON.parse(world.storage.get(SESSION_KEY) ?? "null");

export const draft = {
  kind: "sighted",
  lat: -17.39,
  lng: -66.15,
  zoneId: null,
  hoursAgo: 0,
  seenAt: "2026-12-23T10:00:00.000Z",
  size: null,
  colors: [],
  hasCollar: null,
  note: "",
};

export const lost = {
  kind: "lost",
  lat: -17.39,
  lng: -66.15,
  zoneId: null,
  seenAt: "2026-12-09T16:00:00.000Z",
  size: null,
  sex: null,
  colors: [],
  hasCollar: null,
  name: "Toby",
  description: "",
  question: "",
};

/** La foto temporal que deja el procesado. */
export function photo(name = "nueva") {
  const uri = `file:///cache/${name}.jpg`;
  world.files.set(uri, `jpeg ${name}`);
  return uri;
}

export const savedPhotos = () => [...world.files.keys()].filter((uri) => uri.startsWith("file:///doc/"));
