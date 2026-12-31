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
  "expo-network",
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
export const MARK_KEY = "clarita.cuenta";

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
    /** Cada clave que la app pidió refrescar. */
    invalidated: [],
    /** La relectura no termina hasta que se cumpla (sin red react-query la pausa). */
    holdRefresh: null,
    /** Lo que se escribió en las tablas y en decide_match. */
    writes: [],
    /** Cuerpo de cada respond_contact_request y contact_whatsapp. */
    rpc: [],
    /** Cada refetchQueries que pidió la app. */
    refetched: [],
    /** Solicitudes de contacto, lo que entrega contact_whatsapp y lo que se abrió fuera de la app. */
    contacts: [],
    whatsapp: null,
    opened: [],
    failOpen: false,
    /** correo → id de las cuentas, y el último código mandado a cada correo. */
    emails: new Map(),
    codes: new Map(),
    profiles: new Map(),
    objects: new Set(),
    /** Cada subida que llegó a guardarse, en orden. */
    uploads: [],
    calls: [],
    tokens: [],
    gates: new Map(),
    replies: new Map(),
    failRead: false,
    failMark: false,
    /** La siguiente lectura de la sesión guardada espera a esta promesa. */
    holdSession: null,
    failWrite: false,
    failRender: false,
    picked: null,
    failPicker: false,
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
  uploads: [...world.uploads],
  users: world.users,
});

export const CODE = "12345678";
const emailOf = (user) => [...world.emails].find(([, id]) => id === user)?.[0];
/** Con forma de JWT: la app lee de ahí el claim is_anonymous. */
export const session = (user, expiresIn = 3600, anonymous = !emailOf(user)) => ({
  access_token: `h.${Buffer.from(JSON.stringify({ is_anonymous: anonymous })).toString("base64url")}.token:${user}`,
  refresh_token: `refresh:${user}:${++world.ids}`,
  token_type: "bearer",
  expires_in: expiresIn,
  expires_at: Math.floor(Date.now() / 1000) + expiresIn,
  user: { id: user, is_anonymous: anonymous, email: emailOf(user) ?? "" },
});

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function route(url, method) {
  if (url.pathname === "/auth/v1/signup") return "signup";
  if (url.pathname === "/auth/v1/token") return "refresh";
  if (url.pathname === "/auth/v1/logout") return "logout";
  if (url.pathname === "/auth/v1/user" && method === "PUT") return "updateUser";
  if (url.pathname === "/auth/v1/otp") return "otp";
  if (url.pathname === "/auth/v1/verify") return "verify";
  if (url.pathname === "/rest/v1/profiles") return "profile";
  if (url.pathname.startsWith("/storage/v1/object/originals/")) return "upload";
  if (url.pathname === "/rest/v1/rpc/publish_report") return "publish";
  if (url.pathname === "/rest/v1/rpc/search_reports") return "search";
  if (url.pathname === "/rest/v1/reports" && method === "DELETE") return "delete";
  if (url.pathname === "/rest/v1/reports" && method === "PATCH") return "patch";
  if (url.pathname === "/rest/v1/reports" && method === "GET") return "mine";
  if (url.pathname === "/rest/v1/report_attributes") return "attributes";
  if (url.pathname === "/rest/v1/contact_requests") return method === "POST" ? "request" : "contacts";
  if (url.pathname === "/rest/v1/rpc/respond_contact_request") return "respond";
  if (url.pathname === "/rest/v1/rpc/decide_match") return "decide";
  if (url.pathname === "/rest/v1/rpc/contact_whatsapp") return "whatsapp";
  throw new Error(`llamada sin simular: ${method} ${url.pathname}`);
}

const authError = (status, code) => json({ code: status, error_code: code, msg: code }, status);

function serve(name, url, init) {
  const authorization = new Headers(init.headers).get("authorization");
  const user = authorization?.split("token:")[1];
  if (name === "updateUser") {
    const { email } = JSON.parse(init.body);
    if (world.emails.has(email) && world.emails.get(email) !== user) return authError(422, "email_exists");
    if (world.emails.get(email) === user) return json({ id: user, email, is_anonymous: false });
    world.codes.set(email, { user, type: "email_change" });
    return json({ id: user, email: "", new_email: email, is_anonymous: true });
  }
  if (name === "otp") {
    const { email } = JSON.parse(init.body);
    world.codes.set(email, { user: world.emails.get(email) ?? `user-${++world.users}`, type: "email" });
    return json({});
  }
  if (name === "verify") {
    const { email, token, type } = JSON.parse(init.body);
    const sent = world.codes.get(email);
    if (!sent || sent.type !== type || token !== CODE) return authError(403, "otp_expired");
    world.codes.delete(email);
    world.emails.set(email, sent.user);
    return json(session(sent.user));
  }
  if (name === "profile") {
    const id = url.searchParams.get("id").replace("eq.", "");
    const claims = JSON.parse(Buffer.from(authorization.split(".")[1], "base64url"));
    const current = world.profiles.get(id) ?? { display_name: null, whatsapp: null };
    if (init.method !== "PATCH") return json(current);
    const next = { ...current, ...JSON.parse(init.body) };
    if (next.whatsapp && claims.is_anonymous) return json({ code: "42501", message: "rls" }, 403);
    world.profiles.set(id, next);
    return json(next);
  }
  if (name === "signup") return json(session(`user-${++world.users}`));
  if (name === "refresh") return json(session(JSON.parse(init.body).refresh_token.split(":")[1]));
  if (name === "search") return json([]);
  if (name === "logout") return new Response(null, { status: 204 });
  if (name === "upload") {
    const path = url.pathname.split("/originals/")[1];
    if (world.objects.has(path)) return json({ statusCode: "409", code: "KeyAlreadyExists", message: "existe" }, 400);
    world.objects.add(path);
    world.uploads.push(path);
    return json({ Id: path, Key: `originals/${path}` });
  }
  if (name === "publish") {
    const { client_ref, photo_paths, ...args } = JSON.parse(init.body);
    let report = world.reports.find((r) => r.author === user && r.clientRef === client_ref);
    if (report) return json(report.id);
    const claims = JSON.parse(Buffer.from(authorization.split(".")[1], "base64url"));
    if (args.kind !== "sighted" && claims.is_anonymous) return json({ code: "KR002", message: "cuenta" }, 400);
    if (!photo_paths.every((path) => path?.startsWith(`${user}/`) && world.objects.has(path))) {
      return json({ code: "KR003", message: "sin subir" }, 400);
    }
    report = { id: `00000000-0000-4000-9000-${String(++world.ids).padStart(12, "0")}`, author: user, clientRef: client_ref, kind: args.kind, paths: photo_paths };
    world.reports.push(report);
    return json(report.id);
  }
  if (name === "request") {
    const body = JSON.parse(init.body);
    world.writes.push({ table: "contact_requests", ...body });
    // La fila que devuelve el insert, como el `.single()` de la app.
    return url.searchParams.get("select")
      ? json({ id: "00000000-0000-4000-a000-0000000000ff", status: "pending", created_at: "2026-12-09T16:00:00+00:00", ...body }, 201)
      : new Response(null, { status: 201 });
  }
  if (name === "respond" || name === "whatsapp") {
    world.rpc.push({ name, ...JSON.parse(init.body) });
    return json(name === "respond" ? true : world.whatsapp);
  }
  if (name === "decide") {
    world.writes.push(JSON.parse(init.body));
    return json(true);
  }
  const eq = (column) => url.searchParams.get(column)?.replace("eq.", "");
  if (name === "contacts") {
    // Como la base: la lectura es por columna.
    const columns = url.searchParams.get("select");
    if (columns.includes("*")) return json({ code: "42501", message: "columnas" }, 403);
    const rows = world.contacts.filter(
      (c) => (!eq("requester_id") || c.requester === eq("requester_id")) && (!eq("reports.author_id") || c.author === eq("reports.author_id")),
    );
    return json(
      rows.map((c) => ({ id: c.id, report_id: c.report_id, message: "hola", answer: null, status: c.status, created_at: "2026-12-09T16:00:00+00:00" })),
    );
  }
  if (name === "attributes") {
    world.writes.push({ table: "report_attributes", method: init.method, ...JSON.parse(init.body) });
    return init.method === "POST" ? new Response(null, { status: 201 }) : json([{ report_id: eq("report_id") }]);
  }
  // Como RLS: solo las filas propias.
  const mine = world.reports.filter(
    (r) => r.author === user && [["id", r.id], ["client_ref", r.clientRef], ["author_id", r.author]].every(([c, v]) => !eq(c) || eq(c) === v),
  );
  if (name === "mine") return json(mine.map(row));
  if (name === "patch") {
    const changes = JSON.parse(init.body);
    world.writes.push({ table: "reports", ...changes });
    mine.forEach((r) => Object.assign(r, changes));
    return json(mine.map(({ id }) => ({ id })));
  }
  world.reports = world.reports.filter((r) => !mine.includes(r));
  return json(mine.map(({ id }) => ({ id })));
}

/** La fila como la devuelve PostgREST con sus relaciones. */
const row = (report) => ({
  id: report.id,
  kind: report.kind,
  status: report.status ?? "active",
  name: report.name ?? null,
  description: null,
  verification_question: null,
  seen_at: "2026-12-09T16:00:00+00:00",
  public_after: "2026-12-09T16:00:00+00:00",
  hidden_at: null,
  client_ref: report.clientRef,
  report_attributes: null,
  report_photos: [],
});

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
export const onlineManager = {
  isOnline: () => world.online,
  subscribe: (listener) => world.onOnline.push(listener),
  setEventListener() {},
};
export const focusManager = { setFocused() {} };
export class QueryClient {
  data = new Map();
  setQueryData(key, value) {
    const id = JSON.stringify(key);
    this.data.set(id, typeof value === "function" ? value(this.data.get(id)) : value);
  }
  getQueryData(key) {
    return this.data.get(JSON.stringify(key));
  }
  invalidateQueries({ queryKey }) {
    world.invalidated.push(queryKey.join("/"));
    return world.holdRefresh ?? Promise.resolve();
  }
  setQueriesData({ queryKey }, update) {
    const prefix = JSON.stringify(queryKey).slice(0, -1);
    for (const [key, value] of this.data) if (key.startsWith(prefix)) this.data.set(key, update(value));
  }
  refetchQueries(filters) {
    world.refetched.push(filters);
    return Promise.resolve();
  }
  removeQueries({ queryKey }) {
    const prefix = JSON.stringify(queryKey).slice(0, -1);
    for (const key of this.data.keys()) if (key.startsWith(prefix)) this.data.delete(key);
  }
}
// Devuelve las opciones: así se prueba cuándo una consulta está activa.
export const useQuery = (options) => options;
export const useEffect = () => {};
export const useSyncExternalStore = (_, getSnapshot) => getSnapshot();

export const Linking = {
  openURL: async (url) => {
    // El error de verdad de Android incluye la dirección.
    if (world.failOpen) throw new Error(`Could not open URL '${url}'`);
    world.opened.push(url);
  },
};

// --- AsyncStorage ---
const written = () => world.onWrite?.();
export default {
  getItem: async (key) => {
    if (world.failRead && key === RECORD_KEY) throw new Error("lectura");
    if (world.failMark && key === MARK_KEY) throw new Error("lectura");
    if (world.holdSession && key === SESSION_KEY) {
      const held = world.holdSession;
      world.holdSession = null;
      await held;
    }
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
export const launchCameraAsync = async (options) => {
  world.options = options;
  if (world.failPicker) throw new Error("copia fallida");
  return { assets: world.picked ? [world.picked].flat().map((uri) => ({ uri })) : null };
};
export const launchImageLibraryAsync = launchCameraAsync;
export const SaveFormat = { JPEG: "jpeg" };
export const ImageManipulator = {
  manipulate: (source) => ({
    renderAsync: async () => {
      if (world.failRender || source.includes("rota")) throw new Error("foto rota");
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
