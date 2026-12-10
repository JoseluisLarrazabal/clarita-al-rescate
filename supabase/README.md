# Supabase

Esquema, migraciones y config. Versión del CLI fijada en el `package.json` raíz (`pnpm exec supabase ...`). Requiere Docker.

## Desarrollo local

```
pnpm db:start   # levanta el stack local (puertos 553xx, para no chocar con otros proyectos)
pnpm db:reset   # recrea la BD y reaplica supabase/migrations
pnpm db:types   # regenera packages/shared/src/database.types.ts desde la BD local
pnpm db:stop
```

Studio: http://127.0.0.1:55323. Cambiar el esquema = nueva migración (`pnpm exec supabase migration new <nombre>`), luego `db:reset` y `db:types`.

## Staging y prod (los crea el CTO)

El plan free permite 2 proyectos (ADR-0007): uno `staging`, otro `prod`.

1. Crear cada proyecto en el dashboard de Supabase (Free).
2. Vincular y aplicar migraciones: `pnpm exec supabase link --project-ref <ref>` y `pnpm exec supabase db push`.
3. Los project refs, claves y contraseñas de BD NO van al repo (es público): solo en GitHub secrets o en un `.env*` local (ignorado por git).

Los proyectos free se pausan tras 7 días sin actividad. Decisión del CTO: sin keepalive.
