# Handoff — Clarita al Rescate

## Reanudación (leer primero)
- **Hito activo:** fundación de producto (plan: [`plan-fundacion.md`](plan-fundacion.md)).
- **Estado:** plan de fundación completo salvo merge. Docs, council, Linear (77 issues + 5 docs), bake-off (CTO eligió A), A v2 iterada y `DESIGN.md` v1. CLA-33 Done.
- **Siguiente paso concreto:** merge del PR #1 (confirmación del CTO: no hay CI) → arrancar M0 por CLA-18 (monorepo) y CLA-19 (CI + branch protection), y en paralelo CLA-24 (set de evaluación con refugios) y CLA-31 (entrevistas), que no son código.
- **Verificación:** `gh pr view 1` · Linear: proyecto MVP con M0–M4 · `docs/DESIGN.md`.
- **Rama:** `docs/fundacion`.

## Fuentes de verdad
| Doc | Qué |
|---|---|
| [`prd.md`](prd.md) | Problema, usuarios, alcance, métricas |
| [`architecture.md`](architecture.md) | Sistema, datos, flujos, seguridad |
| [`adr/`](adr/) | Decisiones 0001–0006 |
| [`council-2026-12-09-arquitectura.md`](council-2026-12-09-arquitectura.md) | Council y cambios al plan |
| [`mvp-prioritization.md`](mvp-prioritization.md) | Riesgo primero, RICE, MoSCoW, Kano |
| [`ux-flows.md`](ux-flows.md) | Flujos F1–F6, estados y vacíos |
| [`brand.md`](brand.md) | Marca, voz, decisión del bake-off |
| [`DESIGN.md`](DESIGN.md) | Design system v1: tokens, componentes, anti-patrones |
| [`design/`](design/) | Fuentes del bake-off (A, B) y A v2 iterada |
| [`backlog.md`](backlog.md) | Fuente única de los issues de Linear |

## Externos
- Linear: workspace "Clarita al Rescate", team `CLA`. Proyectos: [MVP Piloto Cochabamba](https://linear.app/clarita-al-rescate/project/clarita-mvp-piloto-cochabamba-703472a54ea9) (M0–M4, 16 épicas CLA-2…17, 67 issues CLA-18…84, 44 relaciones blocked-by, 4 docs) y [Post-MVP](https://linear.app/clarita-al-rescate/project/clarita-post-mvp-de32347958c9) (CLA-85…93). Mapeo: M0-nn = CLA-(17+nn), M1 = 32+nn, M2 = 40+nn, M3 = 57+nn, M4 = 71+nn.
- Cycles: no se crean por MCP; activarlos a mano en Linear si se quieren sprints.
- GitHub: repo público `clarita-al-rescate`.

## Decisiones (2026-12-09)
- CTO: Expo iOS+Android + web pública · repo público · piloto Cochabamba · Linear workspace propio.
- Council: web pública vía Edge Function (Next.js a post-MVP) · benchmark DINOv2/MegaDescriptor/CLIP con eval realista · `model_version` · privacidad y anti-abuso en MVP.

## Pendiente de aprobación del CTO (gastos)
- Supabase Pro antes del piloto público.
- Hosting del servicio de visión (tras spike M0).
- Cuentas Apple Developer (USD 99/año) y Google Play (USD 25).
Ningún gasto ejecutado.

## No verificado
Recall real del matching · precios actuales de proveedores · APIs/versiones de librerías · normativa boliviana de datos · render real de los canvases de diseño (solo revisión de markup y contrastes calculados) · Codex: no corrió (PR solo de docs, sin diff de código).

## Planes cerrados
- `plan-fundacion.md` — completo al mergear PR #1. Resultado: backlog MVP en Linear, arquitectura y design system definidos; cambio vs plan aprobado: web pública por Edge Function (council).
