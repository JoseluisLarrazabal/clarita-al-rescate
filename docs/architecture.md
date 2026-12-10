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
| `profiles` | id (= auth.uid), display_name, whatsapp (privado), is_anonymous | WhatsApp solo visible al dueño |
| `reports` | id, author_id, kind (`lost`·`sighted`·`sheltered`·`community`), status (`active`·`reunited`·`closed`·`hidden`), name, description, verification_question, location (geography Point, exacta), public_location (aprox. ~300 m), seen_at, public_after, created_at | `public_after` = retraso público de avistamientos |
| `report_photos` | id, report_id, storage_path, public_path, bbox, embedding vector(384 o según modelo), model_version, quality, process_status (`pending`·`done`·`failed`·`rejected`), attempts | HNSW sobre embedding |
| `report_attributes` | report_id, size, colors[], sex, collar, breed_guess | Filtros y score híbrido |
| `matches` | id, lost_report_id, other_report_id, score, status (`suggested`·`confirmed`·`rejected`), decided_by | Unique (lost, other). Confirmados = dataset futuro |
| `contact_requests` | id, report_id, requester_id, answer, status (`pending`·`accepted`·`declined`) | El WhatsApp se revela solo en `accepted` |
| `zone_subscriptions` | user_id, center geography, radius_m, daily_cap | Alertas por zona |
| `devices` | user_id, expo_push_token, platform | |
| `flags` | target_type, target_id, reporter_id, reason | Ocultamiento automático por umbral |

## Flujos de sistema

**Publicar + matching (asíncrono):** la app crea `reports` + sube foto → fila `report_photos` en `pending` → webhook de BD invoca `process-photo` (idempotente por photo_id) → visión devuelve bbox + embedding o `rejected` (sin perro) → guarda → `match_reports(report_id)` (kNN + filtros) → inserta `matches` nuevos → `notify` envía push a dueños de `lost` afectados. `pg_cron` reintenta `pending`/`failed` con backoff (máx. 5).

**Buscar con foto:** `search-by-photo` embebe la foto sin persistirla (o la persiste solo si el usuario publica) → `match_reports` con centro y radio del usuario → top-k.

**Score híbrido (inicial, a calibrar en M0):** `score = w1·coseno + w2·decay(distancia) + w3·decay(Δt) + w4·coincidencia_atributos`. Filtros duros: radio ≤ 10 km por defecto, Δt ≤ 60 días, kind compatible.

## Seguridad
- RLS en todas las tablas; políticas con tests (pgTAP o SQL en CI).
- Lectura pública solo por vistas que exponen `public_location` y respetan `public_after` y `status <> hidden`.
- Service-role solo en Edge Functions. Secreto compartido rota entre Supabase y visión.
- Rate limit en Edge Functions por uid + dispositivo + IP.
- Storage: originales privados; derivadas públicas sin EXIF.

## Entornos
`dev` (local con Supabase CLI, sin proyecto en la nube) · `staging` (proyecto Supabase free + build preview EAS) · `prod` (proyecto Supabase free). Dos proyectos en la nube: el máximo del free tier. Migraciones solo vía CLI y PR. `pg_dump` semanal cifrado de prod como artifact privado de GitHub Actions (nunca en el repo, que es público). Todo en free tier: ADR-0007.

## No verificado
Tamaños de embedding de MegaDescriptor/CLIP, latencias de CPU, costos de hosting: se miden en M0.
