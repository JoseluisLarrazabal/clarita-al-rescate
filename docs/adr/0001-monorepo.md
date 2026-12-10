# ADR-0001 — Monorepo pnpm + Turborepo

- Estado: aceptado · 2026-12-09
- Contexto: 1 dev + agentes. App Expo, Edge Functions (Deno/TS), servicio de visión (Python) y tipos/tokens compartidos.
- Decisión: un repo. `apps/mobile` (Expo), `services/vision` (Python, fuera del workspace JS), `supabase/` (migraciones, funciones, seed), `packages/shared` (esquemas Zod, tipos generados, tokens de diseño). pnpm workspaces + Turborepo para caché de tareas.
- Alternativas: polyrepo (más fricción para 1 persona); Nx (más pesado).
- Consecuencias: un solo CI; tokens y tipos sin publicar paquetes. El servicio Python tiene su propio job de CI.
- Revertir: separar `services/vision` a su repo; no afecta a la app.
