# Arquitectura — Clarita al Rescate

Decisiones en [`adr/`](adr/). Council en [`council-2026-12-09-arquitectura.md`](council-2026-12-09-arquitectura.md).

## Vista general

```
 App Expo (iOS/Android)                       Navegador (link de WhatsApp/Facebook)
   │  supabase-js (sesión anónima o cuenta)       │
   ▼                                              ▼
 Supabase ─────────────────────────────────── Edge Function `share` (HTML + OG /a/{id})
   ├─ Auth (anónima, email, Google, Apple)
   ├─ Postgres + PostGIS + pgvector (RLS en todo)
   ├─ Storage (fotos originales privadas, derivadas públicas sin EXIF)
   ├─ Edge Functions: process-photo · search-by-photo · contact-request · notify · share
   └─ pg_cron: reproceso de fotos atascadas, expiración de avisos, digest de zona
            │ HTTPS + secreto compartido
            ▼
 Servicio de visión (Python FastAPI + ONNX, contenedor scale-to-zero)
   detectar perro → recortar → embedding (model_version) → [blur caras/placas]
            
 Expo Push · Sentry · PostHog
```

## Modelo de datos (v1)

| Tabla | Campos clave | Notas |
|---|---|---|
| `profiles` | id (= auth.uid, cascade), display_name (≤60), whatsapp (E.164, privado) | Se crea sola al crear el usuario. Sin `is_anonymous`: ya está en `auth.users` y en el token |
| `reports` | id, author_id, kind (`lost`·`sighted`·`sheltered`·`community`), status (`active`·`reunited`·`closed`), hidden_at, hidden_reason (`flags`·`moderation`·`suspension`·`removed`), restored_at (ya no se oculta solo; se borra si cambia el texto o suma fotos), deleted_at (borrado por el autor con pruebas), name, description, verification_question, location (exacta), public_location, seen_at, public_after, created_at | `public_location` = centro de la celda fija de 0,003° (~330 m, ≤ ~235 m de error; 0,009° (~1 km) y ≤ ~690 m para `community`, múltiplo exacto de la fina: la celda fina cae dentro de la gruesa), columna generada. **Toda búsqueda, alerta y distancia usa `public_location`**; `location` no tiene índice. `created_at` y `public_after` los fija un trigger al insertar: `public_after` = `created_at` + 30 min para `sighted` y `community`. `location`, `kind`, `created_at` y `public_after` son inmutables tras crear; `seen_at` futuro se recorta a `now()`. `author_id` se protege con permisos, no con trigger. El feed filtra `status = 'active' and hidden_at is null`. Un aviso con `deleted_at` nunca está activo |
| `report_attributes` | report_id, size, sex, colors[], has_collar (null = no se sabe), breed_guess | Filtros y score híbrido |
| `report_photos` | id, report_id, position (0–4, única por aviso; 0 = portada), storage_path, public_path, bbox, embedding vector(384), model_version, quality, process_status (`pending`·`done`·`failed`·`rejected`), attempts (0–5), next_attempt_at | Sin índice vectorial (las coincidencias filtran y ordenan exacto). Embedding y model_version van juntos; `done` exige embedding y public_path. Reintentos por `next_attempt_at`. Otra dimensión = migración + reproceso |
| `matches` | id, lost_report_id, other_report_id, score, status (`suggested`·`confirmed`·`rejected`), decided_by, decided_at | Unique (lost, other). Confirmados = dataset futuro |
| `contact_requests` | id, report_id, requester_id, message, answer, status (`pending`·`accepted`·`declined`), decided_at, report_snapshot (texto del aviso al pedir; la app no lo lee) | Unique (report, requester): un rechazo no se insiste. El WhatsApp se revela solo en `accepted` |
| `zone_subscriptions` | user_id (PK: una zona por persona), center geography, radius_m (500–10000), daily_cap (1–20) | Alertas por zona |
| `devices` | user_id, expo_push_token (unique), platform (`ios`·`android`) | |
| `flags` | target_type (`report`·`contact_request`), target_id, reporter_id (null si se borra la cuenta), reason, target_author_id, target_snapshot, reviewed_at (moderación) | Unique por reporter y objetivo. Un trigger copia autor y contenido denunciado (nunca ubicación exacta ni WhatsApp): la prueba sobrevive al borrado de cuentas y avisos, 90 días. 3 sin revisar sobre un aviso lo ocultan, salvo que moderación ya lo haya restaurado |
| `storage_deletions` | id, created_at, storage_path, public_path | Cola: un trigger anota los archivos de cada `report_photos` borrada (también en cascada); la consume un job con service_role |

Las 10 tablas tienen RLS activada; los permisos de cada rol están en Seguridad; los privilegios por defecto de `postgres` en `public` están cerrados (tablas, secuencias y funciones futuras), `service_role` con grants explícitos. Borrar la cuenta (`delete_account`) borra todo en cascada; quedan las copias dentro de `flags`. Valores cerrados = enums de Postgres, verificados contra los de `@clarita/shared` en `tsc`.

## Flujos de sistema

**Publicar + matching (asíncrono, [`plan-pipeline-v1.md`](plan-pipeline-v1.md)):** la app sube el original y crea `reports` + `report_photos` en `pending` → cuando el aviso se hace público, `pg_cron` (cada minuto, sin webhook) llama a `process-photo` por `pg_net` → `claim_photos` toma de a una y deja programado el reintento → visión devuelve bbox (null si no ve un perro), embedding y la derivada WebP; 413/415/422 u original ausente = `rejected` → la derivada va a `photos` → `complete_photo` guarda y crea `matches` (`private.match_reports`: filtros duros y orden exacto, sin HNSW) → se borra el original. Las fallas de una foto quedan `failed` y se reintentan con backoff (máx. 5); las generales no gastan intento; a los 7 días se abandona y se borra el original. Reabrir un aviso vuelve a buscar coincidencias. Cada hora se limpia Storage. El envío de push (`notify`) es M3.

**Buscar con foto:** `search-by-photo` embebe la foto sin persistirla (o la persiste solo si el usuario publica) → `match_reports` con centro y radio del usuario → top-k.

**Score híbrido (inicial, a calibrar en M0):** `score = w1·coseno + w2·decay(distancia) + w3·decay(Δt) + w4·coincidencia_atributos`. Filtros duros: radio ≤ 10 km por defecto, Δt ≤ 60 días, kind compatible.

## Seguridad
- RLS en todas las tablas; políticas con tests (pgTAP o SQL en CI).
- **Permisos v1 (CLA-22, [`plan-rls-v1.md`](plan-rls-v1.md)):** `anon` no toca ninguna tabla. La lectura pública sale solo por `search_reports` y `get_report` (funciones `security definer`, sin vistas): `public_location`, fechas en tandas de 15 min, sin autor ni datos de moderación. Un aviso aparece al cerrar la tanda de su `public_after`.
- La sesión anónima también es `authenticated`: publica solo `sighted`. Perdidos, refugio, comunitarios, contacto, denuncias y WhatsApp exigen cuenta (`private.is_account()`: claim `is_anonymous` en `false`).
- En las tablas cada quien ve y edita solo lo suyo, con grants por columna. El contacto se responde con `respond_contact_request` y el WhatsApp del autor sale solo por `contact_whatsapp`, a quien pidió y fue aceptado, mientras el aviso siga activo.
- **Topes en la base ([`plan-cierre-mvp.md`](plan-cierre-mvp.md)):** por cuenta y hora, 10 avisos, 5 solicitudes de contacto y 10 denuncias.
- **Aviso oculto:** su autor lo lee, pero no lo edita, borra, cambia fotos ni responde. Con solicitudes o denuncias, borrar un aviso borra sus fotos, lo saca de la vista y guarda la fila 90 días; lo retirado también se purga a los 90 días (pg_cron `retention` la purga, igual que las denuncias).
- **Moderación:** vista y funciones del esquema `private`, solo para el dueño de la base. Suspender usa `auth.users.banned_until`; el token vigente dura hasta 1 h ([`../supabase/README.md`](../supabase/README.md)).
- Service-role solo en Edge Functions. Secreto compartido rota entre Supabase y visión.
- Rate limit en Edge Functions por uid + dispositivo + IP.
- Storage ([`plan-storage-v1.md`](plan-storage-v1.md)): `originals` privado, la app solo sube a su prefijo; `photos` público por URL, escribe solo `service_role`, sin EXIF y con ruta al azar.

## Entornos
`dev` (local con Supabase CLI, sin proyecto en la nube) · `cloud` (un proyecto Supabase free, `clarita-al-rescate`: hace de staging hasta la beta y será prod; se separa en M4, ADR-0007). Migraciones solo vía CLI y PR. `pg_dump` semanal cifrado de prod a un repo privado aparte, nunca como artifact de este repo, que es público (ADR-0007). Todo en free tier: ADR-0007.

## No verificado
Tamaños de embedding de MegaDescriptor/CLIP, latencias de CPU, costos de hosting: se miden en M0.
