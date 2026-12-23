// El teléfono y el servidor de mentira para probar la cola y la sesión con `node --test`: reemplaza los
// módulos nativos que importa lib/ y contesta las llamadas de Supabase. supabase-js es el de verdad.
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";

process.env.EXPO_PUBLIC_SUPABASE_URL = "http://fake.local";
process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "clave-de-prueba";

const FAKED = new Set([
  "@react-native-async-storage/async-storage",
  "@tanstack/react-query",
  "expo-crypto",
  "expo-file-system",
  "expo-image-manipulator",
  "expo-image-picker",
  "react",
  "react-native",
]);
const LIB = new URL("..", import.meta.url).href;

registerHooks({
  resolve(specifier, context, next) {
    const parent = context.parentURL ? new URL(context.parentURL) : null;
    if (parent && parent.href.startsWith(LIB) && FAKED.has(specifier)) return next(import.meta.url, context);
    // El código de la app importa sin extensión (lo resuelven Metro y tsc).
    if (parent?.pathname.endsWith(".ts") && specifier.startsWith(".")) {
      const url = new URL(`${specifier}.ts`, parent);
      // La misma marca "?v=" que quien importa: cada "arranque de la app" carga módulos nuevos.
      if (url.href.startsWith(LIB)) url.search = parent.search;
      if (existsSync(new URL(url.pathname, url))) return { url: url.href, shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    const source = url.startsWith(LIB) && new URL(url).pathname.endsWith(".ts");
    return next(url, source ? { ...context, format: "module-typescript" } : context);
  },
});

// auth-js avisa por consola cada renovación fallida, que aquí son a propósito.
const warn = console.warn;
console.warn = (first, ...rest) => first?.__isAuthError || warn(first, ...rest);

export const SESSION_KEY = "sb-fake-auth-token";
export const RECORD_KEY = "clarita.pendiente";

export const world = {};

export function reset() {
  Object.assign(world, {
    storage: new Map(),
    files: new Map(),
    dirs: new Set(),
    onForeground: [],
    onOnline: [],
    online: true,
    users: 0,
    reports: [],
    objects: new Set(),
    calls: [],
    tokens: [],
    gates: new Map(),
    replies: new Map(),
    failRead: false,
    failWrite: false,
    failRender: false,
    picked: null,
    onWrite: null,
    clock: 0,
    ids: 0,
  });
}
reset();

const realNow = Date.now.bind(Date);
// Para que auth-js no espere sus reintentos de 30 s de verdad.
Date.now = () => realNow() + world.clock;

export const foreground = () => world.onForeground.forEach((listener) => listener("active"));
export const connect = () => {
  world.online = true;
  world.onOnline.forEach((listener) => listener(true));
};

/** La siguiente llamada a `route` se queda esperando: `arrived` avisa que llegó y `release` la suelta. */
export function gate(route) {
  let release, arrive;
  const held = new Promise((resolve) => (release = resolve));
  const arrived = new Promise((resolve) => (arrive = resolve));
  world.gates.set(route, { held, arrive });
  return { arrived, release };
}

export const snapshot = () => ({
  storage: new Map(world.storage),
  files: new Map(world.files),
  dirs: new Set(world.dirs),
  reports: world.reports.map((report) => ({ ...report })),
  objects: new Set(world.objects),
  users: world.users,
});

export const session = (user, expiresIn = 3600) => ({
  access_token: `token:${user}`,
  refresh_token: `refresh:${user}:${++world.ids}`,
  token_type: "bearer",
  expires_in: expiresIn,
  expires_at: Math.floor(Date.now() / 1000) + expiresIn,
  user: { id: user },
});

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function route(url, method) {
  if (url.pathname === "/auth/v1/signup") return "signup";
  if (url.pathname === "/auth/v1/token") return "refresh";
  if (url.pathname === "/auth/v1/logout") return "logout";
  if (url.pathname.startsWith("/storage/v1/object/originals/")) return "upload";
  if (url.pathname === "/rest/v1/rpc/publish_report") return "publish";
  if (url.pathname === "/rest/v1/rpc/search_reports") return "search";
  if (url.pathname === "/rest/v1/reports" && method === "DELETE") return "delete";
  throw new Error(`llamada sin simular: ${method} ${url.pathname}`);
}

function serve(name, url, init) {
  const user = new Headers(init.headers).get("authorization")?.split("token:")[1];
  if (name === "signup") return json(session(`user-${++world.users}`));
  if (name === "refresh") return json(session(JSON.parse(init.body).refresh_token.split(":")[1]));
  if (name === "search") return json([]);
  if (name === "logout") return new Response(null, { status: 204 });
  if (name === "upload") {
    const path = url.pathname.split("/originals/")[1];
    if (world.objects.has(path)) return json({ statusCode: "409", code: "KeyAlreadyExists", message: "existe" }, 400);
    world.objects.add(path);
    return json({ Id: path, Key: `originals/${path}` });
  }
  if (name === "publish") {
    const { client_ref, photo_paths } = JSON.parse(init.body);
    if (!world.objects.has(photo_paths[0])) return json({ code: "KR003", message: "sin subir" }, 400);
    let report = world.reports.find((r) => r.author === user && r.clientRef === client_ref);
    if (!report) world.reports.push((report = { id: `aviso-${++world.ids}`, author: user, clientRef: client_ref }));
    return json(report.id);
  }
  const ref = url.searchParams.get("client_ref").replace("eq.", "");
  const mine = world.reports.filter((r) => r.author === user && r.clientRef === ref);
  world.reports = world.reports.filter((r) => !mine.includes(r));
  return json(mine.map(({ id }) => ({ id })));
}

globalThis.fetch = async (input, init = {}) => {
  const url = new URL(String(input));
  const name = route(url, init.method);
  world.calls.push(name);
  world.tokens.push(new Headers(init.headers).get("authorization") ?? "");
  if (!world.online) throw new TypeError("Network request failed");
  const held = world.gates.get(name);
  if (held) {
    world.gates.delete(name);
    held.arrive();
    await held.held;
    if (!world.online) throw new TypeError("Network request failed");
  }
  const reply = world.replies.get(name);
  if (reply) return reply(() => serve(name, url, init));
  return serve(name, url, init);
};

// --- react-native, react, @tanstack/react-query ---
export const AppState = {
  addEventListener: (_, listener) => {
    world.onForeground.push(listener);
    return { remove() {} };
  },
};
export const onlineManager = { subscribe: (listener) => world.onOnline.push(listener) };
export const useSyncExternalStore = (_, getSnapshot) => getSnapshot();

// --- AsyncStorage ---
const written = () => world.onWrite?.();
export default {
  getItem: async (key) => {
    if (world.failRead && key === RECORD_KEY) throw new Error("lectura");
    return world.storage.get(key) ?? null;
  },
  setItem: async (key, value) => {
    if (world.failWrite && key === RECORD_KEY) throw new Error("disco lleno");
    world.storage.set(key, value);
    written();
  },
  removeItem: async (key) => {
    world.storage.delete(key);
    written();
  },
};

// --- expo-crypto, expo-file-system ---
export const randomUUID = () => `00000000-0000-4000-8000-${String(++world.ids).padStart(12, "0")}`;
export const Paths = { cache: { uri: "file:///cache/" }, document: { uri: "file:///doc/" } };
const join = (parts) => parts.map((part) => part.uri ?? part).reduce((base, name) => base.replace(/\/?$/, "/") + name);

export class File {
  constructor(...parts) {
    this.uri = join(parts);
  }
  get exists() {
    return world.files.has(this.uri);
  }
  async copy(target) {
    if (!this.exists) throw new Error("no está");
    world.files.set(target.uri, world.files.get(this.uri));
  }
  async arrayBuffer() {
    if (!this.exists) throw new Error("no está");
    return new TextEncoder().encode(world.files.get(this.uri)).buffer;
  }
  delete() {
    if (!world.files.delete(this.uri)) throw new Error("no está");
  }
}

export class Directory {
  constructor(...parts) {
    this.uri = `${join(parts)}/`;
  }
  get exists() {
    return world.dirs.has(this.uri);
  }
  create() {
    world.dirs.add(this.uri);
  }
  delete() {
    world.dirs.delete(this.uri);
    for (const uri of world.files.keys()) if (uri.startsWith(this.uri)) world.files.delete(uri);
  }
}

// --- expo-image-picker, expo-image-manipulator ---
export const launchCameraAsync = async () => ({ assets: world.picked ? [{ uri: world.picked }] : null });
export const launchImageLibraryAsync = launchCameraAsync;
export const SaveFormat = { JPEG: "jpeg" };
export const ImageManipulator = {
  manipulate: () => ({
    renderAsync: async () => {
      if (world.failRender) throw new Error("foto rota");
      return {
        saveAsync: async () => {
          const uri = `file:///cache/procesada-${++world.ids}.jpg`;
          world.files.set(uri, "jpeg sin exif");
          return { uri };
        },
      };
    },
  }),
};
