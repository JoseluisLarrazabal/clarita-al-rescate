// process-photo (CLA-46, CLA-47): procesa las fotos listas y, con ?task=cleanup, limpia Storage.
// Los logs solo llevan el id de la foto y el paso que falló: nunca rutas, URLs, embeddings ni secretos.
import { Buffer } from 'node:buffer'
import { timingSafeEqual } from 'node:crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

const MAX_WEBP = 204_800 // tope del bucket photos
// Peor caso de una vuelta: budget + vision + 5 llamadas a Supabase = 140 s, bajo los 150 s de la función.
const LIMITS = { budgetMs: 50_000, visionMs: 40_000, supabaseMs: 10_000 }

const Vision = z.object({
  bbox: z.array(z.number()).length(4).nullable(),
  // Visión normaliza a 1. Fuera de eso el coseno engaña, y un vector en ceros da NaN, que Postgres ordena
  // por encima de todo.
  embedding: z.array(z.number()).length(384).refine((v) => Math.abs(Math.hypot(...v) - 1) <= 0.01),
  model_version: z.string().min(1).max(100),
  photo: z.base64().max(Math.ceil(MAX_WEBP / 3) * 4),
})

// Va a un bucket público: WebP, dentro del tope y sin los bloques EXIF/XMP (ahí viaja el GPS).
function isCleanWebp(b: Buffer): boolean {
  const tag = (at: number) => b.toString('latin1', at, at + 4)
  if (b.length < 20 || b.length > MAX_WEBP || tag(0) !== 'RIFF' || tag(8) !== 'WEBP') return false
  if (b.readUInt32LE(4) + 8 !== b.length) return false // nada escondido al final
  for (let at = 12; at + 8 <= b.length;) {
    if (tag(at) === 'EXIF' || tag(at) === 'XMP ') return false
    const size = b.readUInt32LE(at + 4)
    at += 8 + size + (size % 2)
  }
  return true
}

type Photo = { id: string; storage_path: string; attempts: number }
type Config = { visionUrl: string; visionSecret: string; visionMs: number }

const mark = (db: SupabaseClient, id: string, status: 'failed' | 'rejected') =>
  db.from('report_photos').update({ process_status: status }).eq('id', id).in('process_status', ['pending', 'failed'])

// Falla general (no es culpa de la foto): sin conexión o con estos códigos. No gasta el intento.
class Outage extends Error {}
const OUTAGE = [401, 403, 429, 503]
const failure = (step: string, code: number) => (OUTAGE.includes(code) ? new Outage(step) : new Error(step))

type StorageFailure = { status?: number; statusCode?: string; originalError?: unknown }
// Sin código no hubo respuesta: sin conexión es general; el tiempo agotado puede ser culpa de la foto.
function storageFailure(step: string, error: StorageFailure) {
  const code = Number(error.statusCode ?? error.status)
  if (code) return failure(step, code)
  return (error.originalError as Error | undefined)?.name === 'TimeoutError' ? new Error(step) : new Outage(step)
}

// Lanza = se reintenta con el backoff que ya dejó claim_photos (o en 15 min si es Outage).
async function processPhoto(db: SupabaseClient, photo: Photo, config: Config) {
  const originals = db.storage.from('originals')
  const photos = db.storage.from('photos')
  // Nunca va a funcionar: sin reintento, y el original (con su GPS) se borra.
  const reject = async () => {
    if ((await mark(db, photo.id, 'rejected')).error) throw new Error('reject')
    await originals.remove([photo.storage_path])
    return 'rejected' as const
  }

  const original = await originals.download(photo.storage_path)
  if (original.error) {
    // Solo "no existe el objeto": un bucket o una clave mal puestos también responden 404.
    if ((original.error as { code?: string }).code === 'NoSuchKey') return reject()
    throw storageFailure('download', original.error)
  }

  const res = await fetch(`${config.visionUrl}/embed`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.visionSecret}`, 'Content-Type': 'application/octet-stream' },
    body: original.data,
    signal: AbortSignal.timeout(config.visionMs),
  }).catch((e: Error) => {
    throw e.name === 'TimeoutError' ? e : new Outage('vision sin conexión')
  })
  if (res.status !== 200) {
    await res.body?.cancel()
    if ([413, 415, 422].includes(res.status)) return reject()
    throw failure(`vision ${res.status}`, res.status)
  }
  const vision = Vision.parse(await res.json())
  const webp = Buffer.from(vision.photo, 'base64')
  if (!isCleanWebp(webp)) throw new Error('vision photo')

  const name = `${crypto.randomUUID()}.webp` // al azar: sin uid ni id del aviso
  const upload = await photos.upload(name, webp, { contentType: 'image/webp' })
  if (upload.error) {
    await photos.remove([name])
    throw storageFailure('upload', upload.error)
  }
  const done = await db.rpc('complete_photo', {
    photo_id: photo.id,
    public_path: name,
    bbox: vision.bbox,
    embedding: JSON.stringify(vision.embedding),
    model_version: vision.model_version,
  })
  if (done.error) {
    // Solo un error de la base garantiza que no hubo commit. Sin respuesta, borrar podría romper una
    // foto publicada: si quedó huérfana, la limpieza por hora la borra.
    if (done.status !== 0 && done.error.code) await photos.remove([name])
    const offline = done.status === 0 && !done.error.message.startsWith('TimeoutError')
    throw offline ? new Outage('complete 0') : failure(`complete ${done.status}`, done.status)
  }
  if (!done.data) {
    await photos.remove([name])
    return 'discarded'
  }
  await originals.remove([photo.storage_path]) // si falla, lo borra la limpieza
  return 'done'
}

// En serie y tomando de a una: el intento se cuenta justo antes de procesar y el servicio de visión
// atiende una inferencia a la vez.
async function processPending(db: SupabaseClient, config: Config, budgetMs: number) {
  const counts = { done: 0, rejected: 0, discarded: 0, failed: 0 }
  const start = Date.now()
  let streak = 0 // fallas seguidas que sí cuentan: con 2 ya no parece culpa de una foto
  while (streak < 2 && Date.now() - start < budgetMs) {
    const claim = await db.rpc('claim_photos', { n: 1 })
    if (claim.error) return Response.json({ error: 'claim', ...counts }, { status: 500 })
    const photo = (claim.data as Photo[])[0]
    if (!photo) break
    try {
      counts[await processPhoto(db, photo, config)]++
      streak = 0
    } catch (e) {
      counts.failed++
      // Los errores ajenos (SyntaxError, ZodError) pueden citar la respuesta: solo su nombre.
      const { name, message } = e as Error
      console.error('process-photo', photo.id, name === 'Error' ? message : name)
      if (e instanceof Outage) {
        // Devuelve el intento y corta: el resto de la cola fallaría igual.
        await db.from('report_photos')
          .update({ attempts: photo.attempts - 1, next_attempt_at: new Date(Date.now() + 15 * 60_000).toISOString() })
          .eq('id', photo.id).eq('attempts', photo.attempts).in('process_status', ['pending', 'failed'])
        break
      }
      await mark(db, photo.id, 'failed')
      streak++
    }
  }
  return Response.json(counts)
}

async function cleanup(db: SupabaseClient) {
  const { data, error } = await db.rpc('storage_cleanup')
  if (error) return Response.json({ error: 'cleanup' }, { status: 500 })
  const files = data as { bucket_id: string; name: string }[]
  for (const bucket of ['originals', 'photos']) {
    const names = files.filter((f) => f.bucket_id === bucket).map((f) => f.name)
    if (names.length && (await db.storage.from(bucket).remove(names)).error) {
      console.error('process-photo cleanup', bucket)
      return Response.json({ error: 'remove' }, { status: 500 })
    }
  }
  return Response.json({ removed: files.length })
}

const sha256 = async (text: string) =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))

export async function handle(req: Request, limits: Partial<typeof LIMITS> = {}): Promise<Response> {
  const { budgetMs, visionMs, supabaseMs } = { ...LIMITS, ...limits }
  // Sin este secreto cualquiera gastaría la cuota de visión. Se comparan hashes: mismo largo siempre.
  const secret = Deno.env.get('PROCESS_PHOTO_SECRET')
  const sent = req.headers.get('authorization') ?? ''
  if (!secret || !timingSafeEqual(await sha256(sent), await sha256(`Bearer ${secret}`))) {
    return new Response(null, { status: 401 })
  }

  const key = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ??
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const db = createClient(Deno.env.get('SUPABASE_URL')!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(supabaseMs) }) },
  })
  if (new URL(req.url).searchParams.get('task') === 'cleanup') return cleanup(db)

  const visionUrl = Deno.env.get('VISION_URL')
  const visionSecret = Deno.env.get('VISION_SECRET')
  // Antes de reclamar: sin configuración no se gastan intentos.
  if (!visionUrl || !visionSecret) return Response.json({ error: 'config' }, { status: 500 })
  return processPending(db, { visionUrl, visionSecret, visionMs }, budgetMs)
}
