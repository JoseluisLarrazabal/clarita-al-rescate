# Plan — Cycle 1 (2026-12-10 → 2026-12-17)

Objetivo: dejar la plataforma lista para construir (repo, CI, Supabase) y arrancar la validación de producto y de ML.
Issues: CLA-18 (M0-01), CLA-19 (M0-02), CLA-20 (M0-03), CLA-24 (M0-07), CLA-31 (M0-14).

## Pasos
| # | Issue | PR / entrega | Quién |
|---|---|---|---|
| 1 | CLA-18 monorepo | PR `chore/monorepo`: pnpm workspaces + Turborepo; `apps/mobile` (Expo, plantilla mínima TS), `packages/shared` (Zod: enums del modelo de datos + test), `services/vision` (uv + FastAPI `/health` + pytest + ruff), `supabase/` vacío para paso 3 | Sonnet |
| 2 | CLA-19 CI | PR `ci/checks`: Actions con jobs `js` (typecheck, lint, test, build vía turbo) y `python` (ruff, pytest). Después, branch protection en `main` con esos checks requeridos + PR obligatorio | Sonnet (workflow) · chairman (`gh api` de protección) |
| 3 | CLA-20 Supabase | PR `chore/supabase`: `supabase init`, dev local con Docker, carpeta de migraciones, script de tipos a `packages/shared`. Proyectos cloud staging/prod: los crea el CTO (el MCP no crea proyectos y la cuenta es suya) | Sonnet · CTO |
| 4 | CLA-24 set de evaluación | Kit en `docs/research/kit-set-evaluacion.md`: protocolo de fotos, consentimiento del refugio, plantilla de metadatos. La recolección la hacen personas en Cochabamba | chairman (doc) · CTO/voluntarios |
| 5 | CLA-31 entrevistas | Guion y filtro en `docs/research/guion-entrevistas-m0.md`. Las entrevistas las hace el CTO o un voluntario | chairman (doc) · CTO |

## Decisiones y trampas
- Python fuera del workspace JS (ADR-0001): job de CI propio, sin wrapper de turbo.
- Expo en monorepo pnpm: versión y modo de instalación (aislado vs `node-linker=hoisted`) se confirman con Context7 y `expo-doctor`, no de memoria.
- `build` de mobile = `expo export` (prueba que el bundle compila); sin EAS en CI (cuota free y sin credenciales).
- Sin Prettier, sin jest en mobile todavía: los tests de la app llegan con las pantallas (YAGNI).
- Repo público: nada de secretos, emails ni `.env` en commits. `.env*` en `.gitignore`.
- Gates: CLA-18/20 = riesgo bajo (`/code-review`); CLA-19 = bajo + revisar permisos del workflow (`permissions: contents: read`, sin `pull_request_target`).

## Verificación
- `pnpm install --frozen-lockfile && pnpm turbo typecheck lint test build` en limpio.
- `cd services/vision && uv run ruff check . && uv run pytest`.
- CI verde en el PR; `gh api repos/:owner/:repo/branches/main/protection` muestra los checks requeridos.
- `supabase start` levanta local; `supabase db reset` aplica migraciones; script de tipos genera archivo.

## Estado
- [x] 1 · [x] 2 · [x] 3 (local + 1 proyecto cloud) · [x] 4 (kit; recolección: CTO) · [x] 5 (guion; entrevistas: CTO)
