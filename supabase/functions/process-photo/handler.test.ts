// deno test con dos servidores falsos (Supabase y visión): ejercita las llamadas HTTP reales.
import { deepStrictEqual as equal, ok as assert } from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { handle } from './handler.ts'

const SECRET = 'secreto-de-la-funcion'
const PHOTO = { id: 'f0000000-0000-4000-8000-000000000001', storage_path: 'uid-privado/original.jpg', attempts: 2 }

function webp(chunks: [string, number[]][] = [['VP8 ', [1, 2, 3, 4]]]) {
  const body = Buffer.concat(chunks.map(([tag, data]) => {
    const head = Buffer.alloc(8)
    head.write(tag, 'latin1')
    head.writeUInt32LE(data.length, 4)
    return Buffer.concat([head, Buffer.from(data), Buffer.alloc(data.length % 2)])
  }))
  const head = Buffer.from('RIFF\0\0\0\0WEBP', 'latin1')
  head.writeUInt32LE(body.length + 4, 4)
  return Buffer.concat([head, body])
}

// Vector de norma `norm` con un número reconocible en la primera posición.
const unit = (norm = 1) =>
  Array.from({ length: 384 }, (_, i) => norm * (i === 0 ? 0.123456 : i === 1 ? Math.sqrt(1 - 0.123456 ** 2) : 0))
const good = () => ({
  bbox: [1, 2, 30, 40],
  score: 0.9,
  embedding: unit(),
  model_version: 'm-test',
  width: 640,
  height: 480,
  photo: webp().toString('base64'),
})
const json = (body: unknown, status = 200) => Response.json(body, { status })
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

type Fake = {
  queue?: typeof PHOTO[]
  vision?: (req: Request) => Response | Promise<Response>
  complete?: () => Response | Promise<Response>
  upload?: () => Response
  download?: () => Response | Promise<Response>
  patch?: (body: { process_status?: string }) => Response
  cleanup?: { bucket_id: string; name: string }[]
  visionUrl?: string
}

async function run(fake: Fake, opts: { auth?: string; query?: string; limits?: Parameters<typeof handle>[1] } = {}) {
  const calls: { method: string; path: string; search: string; body: string; headers: Headers }[] = []
  const queue = [...(fake.queue ?? [PHOTO])]
  const supabase = Deno.serve({ port: 0, onListen() {} }, async (req) => {
    const url = new URL(req.url)
    const call = {
      method: req.method,
      path: url.pathname,
      search: url.search,
      body: await req.text(),
      headers: req.headers,
    }
    calls.push(call)
    if (call.path === '/rest/v1/rpc/claim_photos') return json(queue.splice(0, 1))
    if (call.path === '/rest/v1/rpc/complete_photo') return fake.complete?.() ?? json(true)
    if (call.path === '/rest/v1/rpc/storage_cleanup') return json(fake.cleanup ?? [])
    if (call.path === '/rest/v1/report_photos') {
      return fake.patch?.(JSON.parse(call.body)) ?? new Response(null, { status: 204 })
    }
    if (req.method === 'GET') return fake.download?.() ?? new Response('bytes-del-original')
    if (req.method === 'DELETE') return json([])
    return fake.upload?.() ?? json({ Key: call.path, Id: '1' })
  })
  let received: { auth: string | null; body: string } | undefined
  const vision = Deno.serve({ port: 0, onListen() {} }, async (req) => {
    received = { auth: req.headers.get('authorization'), body: await req.clone().text() }
    return fake.vision?.(req) ?? json(good())
  })
  const logs: string[] = []
  const realError = console.error
  console.error = (...args: unknown[]) => logs.push(args.join(' '))
  Deno.env.set('SUPABASE_URL', `http://127.0.0.1:${supabase.addr.port}`)
  Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'service-key')
  Deno.env.set('PROCESS_PHOTO_SECRET', SECRET)
  Deno.env.set('VISION_URL', fake.visionUrl ?? `http://127.0.0.1:${vision.addr.port}`)
  Deno.env.set('VISION_SECRET', 'secreto-de-vision')
  try {
    const res = await handle(
      new Request(`http://fn/process-photo${opts.query ?? ''}`, {
        method: 'POST',
        headers: { Authorization: opts.auth ?? `Bearer ${SECRET}` },
      }),
      opts.limits,
    )
    const body = res.body ? await res.json() : null
    const removed = calls.filter((c) => c.method === 'DELETE').map((c) => ({
      bucket: c.path.split('/').pop(),
      names: JSON.parse(c.body).prefixes as string[],
    }))
    const patches = calls.filter((c) => c.path === '/rest/v1/report_photos').map((c) => ({
      search: c.search,
      body: JSON.parse(c.body),
    }))
    const marks = patches.map((p) => p.body.process_status).filter(Boolean)
    // Intentos devueltos (falla general).
    const released = patches.filter((p) => p.body.attempts !== undefined)
    const uploaded = calls.find((c) => c.method === 'POST' && c.path.startsWith('/storage/v1/object/photos/'))
      ?.path.split('/').pop()
    // Nada sensible en los logs.
    for (const line of logs) {
      for (const secret of [PHOTO.storage_path, SECRET, 'secreto-de-vision', 'service-key', '0.123456', 'UklGR']) {
        assert(!line.includes(secret), `el log filtra ${secret}`)
      }
    }
    const claims = calls.filter((c) => c.path.endsWith('claim_photos')).length
    return { status: res.status, body, calls, removed, marks, released, claims, uploaded, logs, received }
  } finally {
    console.error = realError
    await supabase.shutdown()
    await vision.shutdown()
  }
}

const originalRemoved = { bucket: 'originals', names: [PHOTO.storage_path] }
const counts = (c: Partial<Record<'done' | 'rejected' | 'discarded' | 'failed', number>>) => ({
  done: 0,
  rejected: 0,
  discarded: 0,
  failed: 0,
  ...c,
})

Deno.test('secreto: ausente, malo, parecido o sin configurar = 401 y no toca nada', async () => {
  for (const auth of ['', 'Bearer malo', `Bearer ${SECRET}x`, `Bearer ${SECRET.slice(0, -1)}`, SECRET]) {
    const r = await run({}, { auth })
    equal([r.status, r.calls.length], [401, 0], auth)
  }
  const server = await run({}, {}) // deja las variables puestas
  equal(server.status, 200)
  Deno.env.delete('PROCESS_PHOTO_SECRET')
  const res = await handle(new Request('http://fn', { headers: { Authorization: 'Bearer undefined' } }))
  equal(res.status, 401)
})

Deno.test('sin configuración de visión no se reclama nada', async () => {
  await run({})
  Deno.env.delete('VISION_URL')
  const res = await handle(new Request('http://fn', { headers: { Authorization: `Bearer ${SECRET}` } }))
  equal([res.status, (await res.json()).error], [500, 'config'])
})

Deno.test('200: sube la derivada, completa y borra el original', async () => {
  const r = await run({})
  equal(r.body, counts({ done: 1 }))
  equal(r.received, { auth: 'Bearer secreto-de-vision', body: 'bytes-del-original' })
  assert(/^[0-9a-f-]{36}\.webp$/.test(r.uploaded!))
  const complete = JSON.parse(r.calls.find((c) => c.path.endsWith('complete_photo'))!.body)
  equal(complete, {
    photo_id: PHOTO.id,
    public_path: r.uploaded,
    bbox: [1, 2, 30, 40],
    embedding: JSON.stringify(good().embedding),
    model_version: 'm-test',
  })
  equal(r.removed, [originalRemoved])
  equal(r.marks, [])
  const upload = r.calls.find((c) => c.path.startsWith('/storage/v1/object/photos/'))!
  equal(upload.headers.get('content-type'), 'image/webp') // sin esto el bucket la rechaza
  for (const c of r.calls) equal(c.headers.get('authorization'), 'Bearer service-key', c.path)
})

Deno.test('la clave: SUPABASE_SECRET_KEYS manda sobre la antigua', async () => {
  Deno.env.set('SUPABASE_SECRET_KEYS', '{"default": "sb-clave-nueva"}')
  try {
    const r = await run({})
    for (const c of r.calls) equal(c.headers.get('apikey'), 'sb-clave-nueva', c.path)
  } finally {
    Deno.env.delete('SUPABASE_SECRET_KEYS')
  }
})

Deno.test('la derivada tiene nombre al azar, no el id de la foto', async () => {
  const [a, b] = [(await run({})).uploaded!, (await run({})).uploaded!]
  assert(!a.includes(PHOTO.id) && !b.includes(PHOTO.id) && a !== b)
})

Deno.test('score, width y height no se exigen: no se usan', async () => {
  const r = await run({ vision: () => json({ ...good(), score: undefined, width: undefined, height: undefined }) })
  equal(r.body, counts({ done: 1 }))
})

Deno.test('200 sin perro: bbox null vale', async () => {
  const r = await run({ vision: () => json({ ...good(), bbox: null, score: null }) })
  equal(r.body, counts({ done: 1 }))
})

Deno.test('varias fotos: en serie, de a una, hasta vaciar la cola', async () => {
  const r = await run({ queue: [PHOTO, { ...PHOTO, id: 'f2' }, { ...PHOTO, id: 'f3' }] })
  equal(r.body, counts({ done: 3 }))
  const order = r.calls.map((c) => c.path.split('/').pop()).filter((p) =>
    p === 'claim_photos' || p === 'complete_photo'
  )
  equal(order, [
    'claim_photos',
    'complete_photo',
    'claim_photos',
    'complete_photo',
    'claim_photos',
    'complete_photo',
    'claim_photos',
  ])
})

Deno.test('sin tiempo no reclama', async () => {
  const r = await run({}, { limits: { budgetMs: 0 } })
  equal([r.status, r.calls.length], [200, 0])
})

for (const status of [413, 415, 422]) {
  Deno.test(`visión ${status}: rejected, sin reintento, original borrado`, async () => {
    const r = await run({ vision: () => json({ detail: 'x' }, status) })
    equal(r.body, counts({ rejected: 1 }))
    equal(r.marks, ['rejected'])
    equal(r.removed, [originalRemoved])
    equal(r.uploaded, undefined)
    equal(
      r.calls.find((c) => c.path === '/rest/v1/report_photos')!.search,
      `?id=eq.${PHOTO.id}&process_status=in.%28pending%2Cfailed%29`,
    )
  })
}

Deno.test('no se puede marcar rejected: el original NO se borra', async () => {
  const r = await run({
    vision: () => json({ detail: 'x' }, 415),
    patch: (body) =>
      body.process_status === 'rejected' ? json({ code: '57014' }, 500) : new Response(null, { status: 204 }),
  })
  equal(r.body, counts({ failed: 1 }))
  equal(r.removed, [])
})

const three = () => [PHOTO, { ...PHOTO, id: 'dos' }, { ...PHOTO, id: 'tres' }]

// Falla de la foto: cuenta el intento (failed), sigue con la próxima y corta tras 2 seguidas.
async function own(fake: Fake, limits?: Parameters<typeof handle>[1]) {
  const r = await run({ queue: three(), ...fake }, { limits })
  equal(r.body, counts({ failed: 2 }))
  equal(r.marks, ['failed', 'failed'])
  equal(r.released, [])
  equal(r.removed.filter((x) => x.bucket === 'originals'), [])
  equal(r.claims, 2)
  return r
}

// Falla general: corta en la primera y devuelve el intento, con la próxima fecha a 15 min.
async function outage(fake: Fake) {
  const before = Date.now()
  const r = await run({ queue: three(), ...fake })
  equal(r.body, counts({ failed: 1 }))
  equal(r.marks, [])
  equal(r.claims, 1)
  equal(r.removed.filter((x) => x.bucket === 'originals'), [])
  equal(r.released.length, 1)
  const [{ search, body }] = r.released
  equal(body.attempts, 1) // reclamada con 2
  const wait = Date.parse(body.next_attempt_at) - before
  assert(wait >= 15 * 60_000 && wait < 16 * 60_000, `espera ${wait}`)
  equal(search, `?id=eq.${PHOTO.id}&attempts=eq.2&process_status=in.%28pending%2Cfailed%29`)
  return r
}

for (const status of [201, 400, 404, 500, 502, 504]) {
  Deno.test(`visión ${status}: cuenta el intento`, async () => {
    const r = await own({ vision: () => json(good(), status) })
    equal(r.uploaded, undefined)
    equal(r.logs[0], `process-photo ${PHOTO.id} vision ${status}`)
  })
}

for (const status of [401, 403, 429, 503]) {
  Deno.test(`visión ${status}: falla general, no gasta el intento`, async () => {
    const r = await outage({ vision: () => json(good(), status) })
    equal(r.uploaded, undefined)
    equal(r.logs, [`process-photo ${PHOTO.id} vision ${status}`])
  })
}

Deno.test('una foto mala entre buenas no frena la cola: el corte es por 2 seguidas', async () => {
  let n = 0
  const r = await run({
    queue: [...three(), { ...PHOTO, id: 'cuatro' }],
    vision: () => (n++ % 2 === 0 ? json({}, 500) : json(good())),
  })
  equal(r.body, counts({ failed: 2, done: 2 }))
})

Deno.test('visión: tiempo agotado cuenta el intento', async () => {
  const r = await own({ vision: () => pause(300).then(() => json(good())) }, { visionMs: 50 })
  equal(r.logs[0], `process-photo ${PHOTO.id} TimeoutError`)
})

Deno.test('visión: conexión rechazada es falla general', async () => {
  const server = Deno.serve({ port: 0, onListen() {} }, () => new Response())
  const closed = `http://127.0.0.1:${server.addr.port}`
  await server.shutdown()
  const r = await outage({ visionUrl: closed })
  equal(r.logs, [`process-photo ${PHOTO.id} vision sin conexión`])
})

const storageError = (status: string, code?: string) => () =>
  json({ statusCode: status, error: 'x', message: 'x', code }, 400)

Deno.test('original inexistente: rejected y el lote sigue', async () => {
  let n = 0
  const r = await run({
    queue: three(),
    download: () => (n++ === 0 ? storageError('404', 'NoSuchKey')() : new Response('bytes')),
  })
  equal(r.body, counts({ rejected: 1, done: 2 }))
  equal(r.marks, ['rejected'])
})

Deno.test('404 que no es del objeto (bucket o clave mal puestos): no se rechaza nada', async () => {
  await own({ download: storageError('404', 'NoSuchBucket') })
})

Deno.test('bajar el original: 500 cuenta, 503 es falla general, sin llamar a visión', async () => {
  equal((await own({ download: storageError('500') })).received, undefined)
  equal((await outage({ download: storageError('503') })).received, undefined)
})

Deno.test('bajar el original: tiempo agotado cuenta el intento', async () => {
  await own({ download: () => pause(300).then(() => new Response('x')) }, { supabaseMs: 100 })
})

const bad = (patch: Record<string, unknown>) => () => json({ ...good(), ...patch })
const emb = unit()
const invalid: Record<string, () => Response> = {
  'JSON corrupto': () => new Response('{"embedding":[0.123456,', { headers: { 'content-type': 'application/json' } }),
  'NaN en el embedding (JSON no lo admite)': () => new Response(JSON.stringify(good()).replace('0.123456', 'NaN')),
  'número infinito': () => new Response(JSON.stringify(good()).replace('0.123456', '1e999')),
  'null en el embedding': bad({ embedding: [null, ...emb.slice(1)] }),
  'embedding de 383': bad({ embedding: emb.slice(0, 383) }),
  'embedding de 385': bad({ embedding: [...emb, 0] }),
  'embedding en ceros': bad({ embedding: emb.map(() => 0) }),
  'norma 0,98': bad({ embedding: unit(0.98) }),
  'norma 1,02': bad({ embedding: unit(1.02) }),
  'sin model_version': bad({ model_version: undefined }),
  'bbox de 3': bad({ bbox: [1, 2, 3] }),
  'base64 inválido': bad({ photo: '@@no-es-base64@@' }),
  'no es WebP': bad({ photo: Buffer.from('UklGR no es una imagen, ni de lejos').toString('base64') }),
  'WebP con EXIF': bad({ photo: webp([['VP8 ', [1]], ['EXIF', [1, 2]]]).toString('base64') }),
  'WebP con XMP': bad({ photo: webp([['XMP ', [1]], ['VP8 ', [1]]]).toString('base64') }),
  'WebP con cola': bad({ photo: Buffer.concat([webp(), Buffer.from('GPS')]).toString('base64') }),
  'WebP de 200 KB + 1': bad({ photo: webp([['VP8 ', Array(204_800 - 20 + 1).fill(0)]]).toString('base64') }),
}
for (const [name, vision] of Object.entries(invalid)) {
  Deno.test(`respuesta inesperada (${name}): cuenta el intento, sin subir nada`, async () => {
    const r = await own({ vision })
    equal(r.uploaded, undefined)
  })
}

for (const norm of [0.995, 1.005]) {
  Deno.test(`norma ${norm}: entra`, async () => {
    equal((await run({ vision: bad({ embedding: unit(norm) }) })).body, counts({ done: 1 }))
  })
}

Deno.test('WebP de 200 KB exactos sí entra', async () => {
  const photo = webp([['VP8 ', Array(204_800 - 20).fill(0)]])
  equal(photo.length, 204_800)
  const r = await run({ vision: bad({ photo: photo.toString('base64') }) })
  equal(r.body, counts({ done: 1 }))
})

Deno.test('fila borrada a mitad: complete_photo false = se borra la derivada', async () => {
  const r = await run({ complete: () => json(false) })
  equal(r.body, counts({ discarded: 1 }))
  equal(r.removed, [{ bucket: 'photos', names: [r.uploaded!] }])
  equal(r.marks, [])
})

Deno.test('falla al subir: no completa e intenta borrar lo que haya quedado', async () => {
  const r = await run({ upload: storageError('500') })
  equal(r.body, counts({ failed: 1 }))
  equal(r.removed, [{ bucket: 'photos', names: [r.uploaded!] }])
  assert(!r.calls.some((c) => c.path.endsWith('complete_photo')))
  await outage({ upload: storageError('503') })
})

Deno.test('la base rechaza complete_photo: se borra la derivada', async () => {
  const r = await run({ complete: () => json({ code: '23503', message: PHOTO.storage_path }, 409) })
  equal(r.body, counts({ failed: 1 }))
  equal(r.removed, [{ bucket: 'photos', names: [r.uploaded!] }])
  equal(r.logs, [`process-photo ${PHOTO.id} complete 409`])
})

Deno.test('complete_photo sin respuesta a tiempo: puede haber hecho commit, la derivada se queda', async () => {
  const r = await own({ complete: () => pause(300).then(() => json(true)) }, { supabaseMs: 100 })
  equal(r.removed, [])
})

Deno.test('complete_photo con la conexión cortada: falla general, la derivada se queda', async () => {
  const cutOff = () => new Response(new ReadableStream({ start: (c) => c.error(new Error('corte')) }))
  const r = await outage({ complete: cutOff })
  equal(r.removed, [])
})

Deno.test('complete_photo con 504 de la pasarela: tampoco se borra', async () => {
  const r = await run({ complete: () => json({ message: 'upstream timeout' }, 504) })
  equal([r.body, r.removed], [counts({ failed: 1 }), []])
})

Deno.test('cleanup: borra por la API de Storage, separado por bucket, sin tocar la cola de fotos', async () => {
  const r = await run({
    cleanup: [{ bucket_id: 'originals', name: 'a' }, { bucket_id: 'photos', name: 'b' }, {
      bucket_id: 'originals',
      name: 'c',
    }],
  }, { query: '?task=cleanup' })
  equal(r.body, { removed: 3 })
  equal(r.removed, [{ bucket: 'originals', names: ['a', 'c'] }, { bucket: 'photos', names: ['b'] }])
  assert(!r.calls.some((c) => c.path.endsWith('claim_photos')))
})

Deno.test('cleanup sin nada: ni un borrado', async () => {
  const r = await run({}, { query: '?task=cleanup' })
  equal([r.body, r.removed], [{ removed: 0 }, []])
})
