# Supabase

Esquema, migraciones y config. Versión del CLI fijada en el `package.json` raíz (`pnpm exec supabase ...`). Requiere Docker.

## Desarrollo local

```
pnpm db:start   # levanta el stack local (puertos 553xx, para no chocar con otros proyectos)
pnpm db:reset   # recrea la BD y reaplica supabase/migrations
pnpm db:test    # pgTAP: supabase/tests/*.test.sql
pnpm db:types   # regenera packages/shared/src/database.types.ts desde la BD local
pnpm db:stop
```

`db:reset` carga `supabase/seed.sql`: 5 usuarios `usuarioN@example.com` (sin contraseña usable), 30 avisos ficticios en Cochabamba, 2 coincidencias y 2 solicitudes de contacto; sin fotos. WhatsApp ficticios `+5910000000N`.
Si `db:start` no encuentra la imagen `postgrest:vX`: `supabase link` guarda en `supabase/.temp/` las versiones de los servicios de la nube y el CLI las usa en local; una versión que no existe como imagen rompe el arranque. Borra `supabase/.temp/rest-version` (caché ignorada por git) y arranca de nuevo.
Sesiones anónimas: activas solo en local (`config.jsonc`); en la nube siguen apagadas hasta tener CAPTCHA (M3). Por eso **no se usa `supabase config push`**: subiría esa opción y la confirmación de correo desactivada.
Studio: http://127.0.0.1:55323. Cambiar el esquema = nueva migración (`pnpm exec supabase migration new <nombre>`), luego `db:reset` y `db:types`.

## Pipeline de fotos (`process-photo`)
Plan: [`../docs/plan-pipeline-v1.md`](../docs/plan-pipeline-v1.md). pg_cron revisa cada minuto si hay fotos de avisos ya públicos y, solo entonces, llama a la función con pg_net; la función llama al servicio de visión y guarda con `complete_photo`. Cada hora la misma función (`?task=cleanup`) limpia Storage. No hay webhook.

```
cd supabase/functions/process-photo && deno test --allow-net --allow-env   # tests (Deno 2, servidores falsos)
bash supabase/scripts/concurrency.sh                                       # carreras, con la base local arriba
```
La prueba de punta a punta (cron → función → visión falsa → Storage) está en `scripts/e2e.ts`; los pasos, en su cabecera.

Sin los secretos de Vault los trabajos no llaman a nadie. Sin las variables de la función, responde 401 (sin su secreto) o 500 sin gastar intentos.

**En la nube hay que crear** (nombres; los valores nunca van al repo):

| Dónde | Nombre | Qué es |
|---|---|---|
| Secreto de la función | `PROCESS_PHOTO_SECRET` | Lo que el cron manda como `Authorization: Bearer`. Aleatorio, p. ej. `openssl rand -hex 32` |
| Secreto de la función | `VISION_URL` | URL base del servicio de visión, sin `/embed` |
| Secreto de la función | `VISION_SECRET` | El mismo que tiene el servicio de visión |
| Vault | `process_photo_url` | URL completa de la función (`…/functions/v1/process-photo`) |
| Vault | `process_photo_secret` | El mismo valor que `PROCESS_PHOTO_SECRET` |

`SUPABASE_URL` y la clave secreta las pone la plataforma. Los secretos de la función se cargan con `supabase secrets set --env-file <archivo fuera del repo>`; los de Vault, en el panel (Vault) o con `select vault.create_secret('<valor>', '<nombre>')` desde el editor SQL.

Orden de despliegue: `db push` → secretos de la función → `supabase functions deploy process-photo` (`config.jsonc` le pone `verify_jwt = false`: valida su propio secreto) → secretos de Vault al final, que es lo que enciende los trabajos.

Fotos que agotaron los 5 intentos (hasta tener alerta, M4-05):

```sql
select id, report_id, attempts, next_attempt_at from report_photos where process_status = 'failed' and attempts >= 5;
-- reintentar: update report_photos set attempts = 0, next_attempt_at = now() where id = '…';
```

## Nube (un proyecto free)
Un solo proyecto, `clarita-al-rescate` (Free, sa-east-1): la org ya usa el otro cupo free (ADR-0007, actualización 2026-12-10). Hace de staging hasta la beta y será prod; staging y prod se separan en M4.

El CLI 3.x apunta a **local por defecto**: todo comando contra la nube lleva `--remote`.

```
set -a; . ./.env.local; set +a          # SUPABASE_PROJECT_REF y SUPABASE_DB_PASSWORD
pnpm exec supabase link --project-ref "$SUPABASE_PROJECT_REF"
pnpm exec supabase db push --remote     # aplica supabase/migrations
pnpm exec supabase migration list --remote
pnpm exec supabase db query --remote --read-only "select 1"
```

Project ref, claves y contraseña de BD NO van al repo (es público): solo en `.env.local` (ignorado por git) o en GitHub secrets.

Los proyectos free se pausan tras 7 días sin actividad. Decisión del CTO: sin keepalive.
