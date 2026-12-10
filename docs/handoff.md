# Handoff — Clarita al Rescate

## Reanudación (leer primero)
- **Hito activo:** cycle 1 (plan: [`plan-cycle-1.md`](plan-cycle-1.md)). CLA-18, CLA-19, CLA-20, CLA-24, CLA-31.
- **Estado:** CLA-18 mergeado (PR #2). Kits CLA-24 ([`research/kit-set-evaluacion.md`](research/kit-set-evaluacion.md)) y CLA-31 ([`research/guion-entrevistas-m0.md`](research/guion-entrevistas-m0.md)) listos: recolección y entrevistas las hace el CTO. Monorepo (Expo SDK 58 blank TS, `@clarita/shared` con enums Zod, `services/vision` FastAPI `/health`).
- **CI:** `.github/workflows/ci.yml`, jobs `js` y `python`, requeridos en branch protection de `main` (PR obligatorio).
- **Siguiente paso concreto:** CLA-20 (Supabase local; cloud lo crea el CTO).
- **Verificación:** `pnpm install --frozen-lockfile && pnpm turbo run typecheck lint test build` · `cd services/vision && uv run ruff check . && uv run pytest`.

## Fuentes de verdad
| Doc | Qué |
|---|---|
| [`prd.md`](prd.md) | Problema, usuarios, alcance, métricas |
| [`architecture.md`](architecture.md) | Sistema, datos, flujos, seguridad |
| [`adr/`](adr/) | Decisiones 0001–0007 |
| [`council-2026-12-09-arquitectura.md`](council-2026-12-09-arquitectura.md) | Council y cambios al plan |
| [`mvp-prioritization.md`](mvp-prioritization.md) | Riesgo primero, RICE, MoSCoW, Kano |
| [`ux-flows.md`](ux-flows.md) | Flujos F1–F6, estados y vacíos |
| [`brand.md`](brand.md) | Marca, voz, decisión del bake-off |
| [`DESIGN.md`](DESIGN.md) | Design system v1: tokens, componentes, anti-patrones |
| [`design/`](design/) | Fuentes del bake-off (A, B) y A v2 iterada |
| [`backlog.md`](backlog.md) | Fuente única de los issues de Linear |

## Externos
- Linear: workspace "Clarita al Rescate", team `CLA`. Proyectos: [MVP Piloto Cochabamba](https://linear.app/clarita-al-rescate/project/clarita-mvp-piloto-cochabamba-703472a54ea9) (M0–M4, 16 épicas CLA-2…17, 67 issues CLA-18…84, 44 relaciones blocked-by, 4 docs) y [Post-MVP](https://linear.app/clarita-al-rescate/project/clarita-post-mvp-de32347958c9) (CLA-85…93). Mapeo: M0-nn = CLA-(17+nn), M1 = 32+nn, M2 = 40+nn, M3 = 57+nn, M4 = 71+nn; excepciones agregadas el 2026-12-10: M0-16 = CLA-94, M4-14 = CLA-95.
- Cycles: semanales, activados por el CTO (cycle 1 empieza 2026-12-10). Cycle 1: CLA-18, CLA-19, CLA-20, CLA-24, CLA-31. Cycle 2: CLA-21, CLA-22, CLA-23, CLA-25, CLA-26, CLA-94.
- GitHub: repo público `clarita-al-rescate`.

## Decisiones
- CTO 2026-12-10: solo free tiers (ADR-0007) · sin keepalive (vigila la pausa él mismo) · Google Play pagado, Apple al final · cycles semanales activos · **autoriza mergear todo PR que pase los gates de revisión**, aunque no haya CI con checks requeridos (excepción a la regla 4 para este proyecto).
- CTO: Expo iOS+Android + web pública · repo público · piloto Cochabamba · Linear workspace propio.
- Council: web pública vía Edge Function (Next.js a post-MVP) · benchmark DINOv2/MegaDescriptor/CLIP con eval realista · `model_version` · privacidad y anti-abuso en MVP.

## Costos (decisión del CTO 2026-12-10, ADR-0007)
- Solo free tiers en todo el stack. Supabase Pro descartado. Pausa por inactividad: la vigila el CTO, sin keepalive. Backups propios: M0-16 (CLA-94).
- Google Play: cuenta ya pagada. Apple Developer: al final (M4-14); beta solo Android.
- Ningún gasto ejecutado por el agente.

## No verificado
Recall real del matching · precios actuales de proveedores · APIs/versiones de librerías · normativa boliviana de datos · render real de los canvases de diseño (solo revisión de markup y contrastes calculados) · Codex: no corrió (PR solo de docs, sin diff de código).

## Planes cerrados
- `plan-fundacion.md` — cerrado 2026-12-10 con merge del PR #1 (d443f1d).
  Resultado: backlog MVP en Linear, arquitectura y design system definidos; cambio vs plan aprobado: web pública por Edge Function (council).
