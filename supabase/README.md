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
