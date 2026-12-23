// Integración LOCAL de punta a punta: app (HTTP) → pg_cron → pg_net → process-photo → visión FALSA → base y Storage.
// Deja usuarios y archivos de prueba: correr sobre una base local descartable (db:reset después).
//   printf 'VISION_URL=http://host.docker.internal:55399\nVISION_SECRET=e2e-vision\nPROCESS_PHOTO_SECRET=e2e-secret\n' > /tmp/e2e.env
//   pnpm exec supabase functions serve --env-file /tmp/e2e.env      # en otra terminal
//   deno run -A --config supabase/functions/process-photo/deno.json supabase/scripts/e2e.ts
import { ok as assert } from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'

const API = 'http://127.0.0.1:55321'
const run = async (cmd: string, args: string[], env: Record<string, string> = {}) => {
  const out = await new Deno.Command(cmd, { args, env }).output()
  assert(out.success, new TextDecoder().decode(out.stderr))
  return new TextDecoder().decode(out.stdout).trim()
}
const sql = (q: string) =>
  run('psql', ['-h', '127.0.0.1', '-p', '55322', '-U', 'postgres', '-XqAt', '-c', q], { PGPASSWORD: 'postgres' })
const status = await run('pnpm', ['exec', 'supabase', 'status', '-o', 'env'])
const ANON = status.match(/^ANON_KEY="(.+)"$/m)![1]

// Visión falsa: "rota" la primera vez da 500, "mala" siempre 422, el resto 200.
const WEBP = 'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA'
let broken = 0
const vision = Deno.serve({ port: 55399, hostname: '0.0.0.0', onListen() {} }, async (req) => {
  if (req.headers.get('authorization') !== 'Bearer e2e-vision') return new Response(null, { status: 401 })
  const body = await req.text()
  if (body === 'mala') return new Response(null, { status: 422 })
  if (body === 'rota' && broken++ === 0) return new Response(null, { status: 500 })
  const embedding = Array.from({ length: 384 }, (_, i) => (i === 0 ? 1 : 0))
  return Response.json({ bbox: null, score: null, embedding, model_version: 'e2e', width: 1, height: 1, photo: WEBP })
})

async function session(anonymous: boolean) {
  const db = createClient(API, ANON, { auth: { persistSession: false } })
  const { data, error } = anonymous
    ? await db.auth.signInAnonymously()
    : await db.auth.signUp({ email: `e2e-${crypto.randomUUID()}@example.com`, password: crypto.randomUUID() })
  assert(!error, error?.message)
  return { db, uid: data.user!.id }
}

async function publish(who: Awaited<ReturnType<typeof session>>, kind: string, photos: string[]) {
  const report = await who.db.from('reports')
    .insert({ kind, location: 'POINT(-66.157 -17.3938)', seen_at: new Date(Date.now() - 60_000).toISOString() })
    .select('id').single()
  assert(!report.error, report.error?.message)
  const paths: string[] = []
  for (const [position, content] of photos.entries()) {
    const path = `${who.uid}/${crypto.randomUUID()}.jpg`
    const up = await who.db.storage.from('originals').upload(path, new Blob([content], { type: 'image/jpeg' }))
    assert(!up.error, up.error?.message)
    const row = await who.db.from('report_photos').insert({ report_id: report.data.id, position, storage_path: path })
    assert(!row.error, row.error?.message)
    paths.push(path)
  }
  return { id: report.data.id as string, paths }
}

async function until(what: string, check: () => Promise<boolean>, seconds = 150) {
  const start = Date.now()
  while (!(await check())) {
    assert(Date.now() - start < seconds * 1000, `tiempo agotado: ${what}`)
    await new Promise((r) => setTimeout(r, 2000))
  }
  console.log(`ok - ${what} (${Math.round((Date.now() - start) / 1000)} s)`)
}

const owner = await session(false)
const anon = await session(true)
const lost = await publish(owner, 'lost', ['perdido'])
const seen = await publish(anon, 'sighted', ['visto', 'mala', 'rota'])
const state = () =>
  sql(`select string_agg(process_status::text || ':' || attempts, ',' order by position)
  from report_photos where report_id = '${seen.id}'`)

assert((await state()) === 'pending:0,pending:0,pending:0', 'sin Vault y sin ser público no se procesa')
await sql(`delete from vault.secrets where name like 'process\\_photo%';
  select vault.create_secret('http://kong:8000/functions/v1/process-photo', 'process_photo_url');
  select vault.create_secret('e2e-secret', 'process_photo_secret')`)

const denied = await fetch(`${API}/functions/v1/process-photo`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${ANON}` },
})
await denied.body?.cancel()
assert(denied.status === 401, `secreto malo: ${denied.status}`)
console.log('ok - la función rechaza la clave anónima (401)')

// Como en los tests: adelantar la publicación en vez de esperar 30-45 minutos.
await sql(`alter table reports disable trigger reports_before_write;
  update reports set public_after = now() - interval '1 hour' where id in ('${lost.id}', '${seen.id}');
  alter table reports enable trigger reports_before_write`)

await until('el cron procesa las fotos: done, rejected y failed tras el 500', async () => {
  // El lote para en cada falla pasajera: hace falta más de un minuto del cron.
  return (await state()) === 'done:1,rejected:1,failed:1' &&
    (await sql(`select count(*) from report_photos where report_id = '${lost.id}' and process_status = 'done'`)) === '1'
}, 300)
await sql(
  `update report_photos set next_attempt_at = now() where report_id = '${seen.id}' and process_status = 'failed'`,
)
await until('el reintento termina bien', async () => (await state()) === 'done:1,rejected:1,done:2')

const anonymous = createClient(API, ANON, { auth: { persistSession: false } })
const search = await anonymous.rpc('search_reports', {
  center_lat: -17.3938,
  center_lng: -66.157,
  radius_m: 1000,
  max: 100,
})
assert(!search.error, search.error?.message)
const path = (search.data as { id: string; photo_path: string | null }[]).find((r) => r.id === seen.id)?.photo_path
assert(path && /^[0-9a-f-]{36}\.webp$/.test(path), 'photo_path en search_reports')
const derived = await fetch(`${API}/storage/v1/object/public/photos/${path}`)
assert(derived.status === 200 && (await derived.arrayBuffer()).byteLength === atob(WEBP).length)
console.log('ok - photo_path en search_reports y la derivada se descarga sin sesión')

assert(
  (await sql(`select count(*) from matches where lost_report_id = '${lost.id}' and other_report_id = '${seen.id}'`)) ===
    '1',
)
console.log(
  'ok - coincidencia creada, score',
  await sql(`select score from matches where other_report_id = '${seen.id}'`),
)
assert(
  (await sql(`select count(*) from storage.objects where bucket_id = 'originals'
  and name in (${[...lost.paths, ...seen.paths].map((p) => `'${p}'`).join(',')})`)) === '0',
)
console.log('ok - los cuatro originales borrados (incluido el rechazado)')

// Borrar la foto → la limpieza quita la derivada por la API de Storage y vacía la cola.
const removed = await anon.db.from('report_photos').delete().eq('report_id', seen.id).eq('position', 0)
assert(!removed.error, removed.error?.message)
await sql(`select private.call_process_photo('?task=cleanup')`)
await until(
  'la limpieza borra la derivada de la foto quitada',
  async () =>
    (await sql(`select count(*) from storage.objects where bucket_id = 'photos' and name = '${path}'`)) === '0',
  30,
)
await sql(`select private.call_process_photo('?task=cleanup')`)
await until('la cola queda vacía', async () => (await sql('select count(*) from storage_deletions')) === '0', 30)

await sql(`delete from vault.secrets where name like 'process\\_photo%'`)
await vision.shutdown()
console.log('E2E OK')
