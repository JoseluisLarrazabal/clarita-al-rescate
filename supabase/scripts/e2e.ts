// Integración LOCAL de punta a punta: app (HTTP) → pg_cron → pg_net → process-photo → servicio de visión REAL
// → base y Storage. Entre la función y visión hay un proxy que inyecta un 500 y un 503 una sola vez.
// Deja usuarios y archivos de prueba: correr sobre una base local descartable (db:reset después).
//   (cd services/vision && uv run --group bench python -m bench.export_onnx --out models/)
//   (cd services/vision && VISION_SECRET=e2e-vision uv run uvicorn app.main:app --port 55398)    # otra terminal
//   printf 'VISION_URL=http://host.docker.internal:55399\nVISION_SECRET=e2e-vision\nPROCESS_PHOTO_SECRET=e2e-secret\n' > /tmp/e2e.env
//   pnpm exec supabase functions serve --env-file /tmp/e2e.env                                  # otra terminal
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

// El servicio real hace el trabajo; el proxy solo falla una vez con las fotos marcadas.
const UPSTREAM = Deno.env.get('VISION_UPSTREAM') ?? 'http://127.0.0.1:55398'
const fixture = (name: string) =>
  Deno.readFile(new URL(`../../services/vision/tests/fixtures/${name}.jpg`, import.meta.url))
const faults = new Map([[(await fixture('perro-02')).byteLength, 500], [(await fixture('perro-03')).byteLength, 503]])
const answers: { status: number; bbox?: unknown }[] = []
const proxy = Deno.serve({ port: 55399, hostname: '0.0.0.0', onListen() {} }, async (req) => {
  const body = await req.arrayBuffer()
  const fault = faults.get(body.byteLength)
  if (fault) {
    faults.delete(body.byteLength)
    return new Response(null, { status: fault })
  }
  const res = await fetch(`${UPSTREAM}/embed`, { method: 'POST', headers: req.headers, body })
  const json = await res.json()
  answers.push({ status: res.status, bbox: json.bbox })
  return Response.json(json, { status: res.status })
})

async function session(anonymous: boolean) {
  const db = createClient(API, ANON, { auth: { persistSession: false } })
  const { data, error } = anonymous
    ? await db.auth.signInAnonymously()
    : await db.auth.signUp({ email: `e2e-${crypto.randomUUID()}@example.com`, password: crypto.randomUUID() })
  assert(!error, error?.message)
  return { db, uid: data.user!.id }
}

async function publish(who: Awaited<ReturnType<typeof session>>, kind: string, photos: Uint8Array<ArrayBuffer>[]) {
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
const lost = await publish(owner, 'lost', [await fixture('perro-01')])
const seen = await publish(anon, 'sighted', [
  await fixture('perro-01'),
  new TextEncoder().encode('esto no es una imagen'),
  await fixture('perro-02'),
])
const other = await publish(await session(true), 'sighted', [
  await fixture('perro-03'),
  await fixture('sin-01'),
  await fixture('perro-04'),
])
const state = (id: string) =>
  sql(`select string_agg(process_status::text || ':' || attempts, ',' order by position)
  from report_photos where report_id = '${id}'`)

// Un original que desaparece antes de procesarse: la Storage API real responde "no existe".
const SERVICE = status.match(/^SERVICE_ROLE_KEY="(.+)"$/m)![1]
const admin = createClient(API, SERVICE, { auth: { persistSession: false } })
assert(!(await admin.storage.from('originals').remove([other.paths[2]])).error)

assert((await state(seen.id)) === 'pending:0,pending:0,pending:0', 'sin Vault y sin ser público no se procesa')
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
  update reports set public_after = now() - interval '1 hour' where id in ('${lost.id}', '${seen.id}', '${other.id}');
  alter table reports enable trigger reports_before_write`)

await until('el cron procesa: done, 415 rechazado, 500 contado, 503 devuelto, original ausente rechazado', async () => {
  // El 503 corta el lote: el resto sale en la siguiente vuelta del cron.
  return (await state(seen.id)) === 'done:1,rejected:1,failed:1' &&
    (await state(other.id)) === 'pending:0,done:1,rejected:1' && (await state(lost.id)) === 'done:1'
}, 300)
await sql(`update report_photos set next_attempt_at = now() where process_status in ('pending', 'failed')`)
await until(
  'los reintentos terminan bien',
  async () =>
    (await state(seen.id)) === 'done:1,rejected:1,done:2' && (await state(other.id)) === 'done:1,done:1,rejected:1',
)

assert(answers.filter((a) => a.status === 415).length === 1, 'un 415 del servicio real')
assert(answers.filter((a) => a.status === 200).length === 5, `200 del servicio real: ${JSON.stringify(answers)}`)
assert(answers.some((a) => a.status === 200 && a.bbox === null), 'sin perro: bbox null')
console.log('ok - contrato real:', await sql(`select string_agg(distinct model_version, ',') from report_photos`))
assert(
  (await sql(`select count(*) from report_photos where process_status = 'done'
  and abs(extensions.vector_norm(embedding) - 1) > 0.001`)) === '0',
)
assert(
  (await sql(
    `select count(*) from report_photos where report_id = '${other.id}' and position = 1 and bbox is null`,
  )) === '1',
)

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
const bytes = new Uint8Array(await derived.arrayBuffer())
assert(derived.status === 200 && new TextDecoder().decode(bytes.subarray(8, 12)) === 'WEBP' && bytes.length <= 204_800)
console.log(`ok - photo_path en search_reports y la derivada (${bytes.length} bytes) se descarga sin sesión`)

const scores = await sql(`select string_agg(round(score::numeric, 3)::text || case when other_report_id = '${seen.id}'
  then ' (mismo perro)' else ' (otro)' end, ', ' order by score desc) from matches where lost_report_id = '${lost.id}'`)
assert(scores.split(', ').length === 2 && scores.split(', ')[0].endsWith('(mismo perro)'), scores)
console.log('ok - coincidencias, la del mismo perro primero:', scores)
assert(
  (await sql(`select count(*) from storage.objects where bucket_id = 'originals'
  and name in (${[...lost.paths, ...seen.paths, ...other.paths].map((p) => `'${p}'`).join(',')})`)) === '0',
)
console.log('ok - los siete originales ya no están')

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
await proxy.shutdown()
console.log('E2E OK')
