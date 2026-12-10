# Plan — Clarita al Rescate: fundación de producto, arquitectura, diseño y backlog en Linear

> **Actualización 2026-12-09 (council):** web pública MVP = Edge Function `share` con OG (Next.js pasa a post-MVP); M0 compara DINOv2, MegaDescriptor y CLIP con eval realista; `model_version`; privacidad y anti-abuso en MVP (ADR-0006). Detalle: `council-2026-12-09-arquitectura.md`. Las secciones de abajo mencionan Next.js: quedan superadas por ADR-0004.

## Contexto
App para reunir perros de la calle con sus dueños. Tres actores: quien **avista** un perro en la calle (foto + ubicación), quien **perdió** su perro (aviso), quien **busca con foto** (similitud visual). Carpeta `~/Documents/Clarita` vacía, sin git. Linear: workspace "Clarita al Rescate", team `CLA` vacío (solo labels default Feature/Bug/Improvement; estados Backlog/Todo/In Progress/Done/Canceled/Duplicate). GitHub `JoseluisLarrazabal` autenticado, repo no existe.

Decisiones del CTO (2026-12-09): Expo iOS+Android + web pública · repo GitHub **público** · piloto Cochabamba, Bolivia · Linear en workspace "Clarita al Rescate".

Entregable de esta fase: **no hay código de producto**. Sí: repo con docs, decisiones de arquitectura, brand + design system elegido en bake-off, y Linear lleno (proyectos, milestones, labels, épicas, issues con criterios de aceptación, documentos).

## Corrección de premisa (regla 0)
"Modelo entrenado para reconocer similitudes": **no entrenar desde cero en el MVP**. No hay dataset propio y re-identificar mestizos con fotos de celular es difícil. Enfoque:
1. Detector de perro (YOLO, clase `dog` COCO) → recorte + rechazo de fotos sin perro (moderación gratis).
2. Embedding preentrenado (DINOv2 ViT-S/14, 384 dims; alternativa CLIP si se quiere búsqueda por texto) → `pgvector`.
3. Ranking híbrido: coseno + distancia geográfica (PostGIS) + ventana temporal + atributos (tamaño, color, sexo, collar).
4. Siempre **top-k candidatos con humano decidiendo** ("¿Es él?"), nunca match automático.
5. Fine-tune métrico (triplet/ArcFace) en post-MVP, con pares confirmados por usuarios + datasets públicos.
Gate M0: Recall@10 sobre set de evaluación propio (~150–200 perros de refugios de Cochabamba, ≥2 fotos c/u). Umbral propuesto ≥ 0.6; si no llega, se replantea antes de construir UI de búsqueda.

## Stack (decidido, a validar en `/council`)
| Capa | Elección | Por qué |
|---|---|---|
| Mobile | Expo (SDK actual) + Expo Router + TS, TanStack Query, Zod, react-hook-form, NativeWind, expo-camera/image-picker/location/notifications/image, react-native-maps | Cámara, GPS, push nativos; un código iOS+Android; skill `react-native-patterns` |
| Web pública | Next.js (App Router) en Vercel | SSR + OG images para que el link del aviso se vea bien en WhatsApp/Facebook; landing; legales |
| Backend | Supabase: Postgres + PostGIS + pgvector, Auth (anónimo para avistar, email/Google/Apple para publicar perdido), Storage, RLS, Edge Functions, pg_cron | Un proveedor, RLS, MCP disponible, free tier para piloto |
| Visión | Servicio Python FastAPI + ONNX Runtime CPU (Cloud Run o Fly.io) | Torch no corre en Edge Functions; CPU basta para ~200 ms/foto en piloto |
| Push | Expo Push | Nativo de Expo |
| Observabilidad | Sentry (mobile+web), PostHog (eventos de embudo) | Free tiers |
| Monorepo | pnpm + Turborepo: `apps/mobile`, `apps/web`, `services/vision`, `packages/shared` (Zod, tipos, tokens), `supabase/` | Tokens y esquemas compartidos |
| CI | GitHub Actions: typecheck, lint, test, build + EAS Build; branch protection con checks requeridos | Regla 4: habilita auto-merge |

APIs y versiones se confirman con Context7 al implementar (no verificado ahora).

## Arquitectura (resumen; detalle en `docs/architecture.md` + ADRs)
- **Modelo de datos:** `profiles`, `reports` (kind: `lost` | `sighted` | `sheltered`; status: `active` | `reunited` | `closed` | `hidden`; `location geography(Point)`; `seen_at`), `report_photos` (path, bbox, `embedding vector(384)`, `quality`, `process_status`), `report_attributes` (tamaño, colores[], sexo, collar, raza estimada), `matches` (a, b, score, status: `suggested` | `confirmed` | `rejected`), `zone_subscriptions` (punto + radio), `devices` (push token), `flags` (moderación).
- **Pipeline de foto:** upload a Storage → Edge Function `process-photo` (idempotente) → servicio de visión (detectar, recortar, embed, blur de caras humanas) → guarda embedding → `match_reports()` SQL (kNN + filtros geo/tiempo) → inserta `matches` → push a dueños afectados. `pg_cron` re-procesa fotos atascadas en `pending`.
- **Privacidad:** ubicación del dueño mostrada con fuzz (~300 m); teléfono nunca público (contacto vía WhatsApp opt-in); caras de personas difuminadas en imagen pública; EXIF borrado.
- **Seguridad:** RLS en todas las tablas; service-role solo en Edge Functions; rate limit por usuario/IP en publicación; Storage con paths por usuario.

## Producto y priorización MVP
- **North star:** reencuentros confirmados/mes. **Leading:** % de avisos `lost` con ≥1 candidato relevante en 72 h; tiempo para publicar un avistamiento (meta < 30 s).
- **Riesgos más grandes:** (1) matching inútil, (2) arranque en frío (poca densidad de avisos), (3) abuso/spam. M0 ataca (1); M4 ataca (2) con refugios, voluntarios y grupos de Facebook locales.
- **Técnicas:** RICE para ordenar épicas, MoSCoW por issue (label), Kano para separar básicos de deleitadores, riesgo primero (spike ML antes que UI).
- **Must (MVP):** publicar avistamiento, publicar perdido, buscar con foto, lista + mapa cercano, detalle de aviso, contacto WhatsApp, "¿Es él?" confirmar/rechazar, marcar reunido, push por match y por zona, moderación básica, página web pública por aviso + póster compartible.
- **Should:** blur de caras, cuentas de refugio, filtros avanzados, historia de reencuentro.
- **Could:** chat in-app, búsqueda por texto (CLIP), gamificación de voluntarios.
- **Won't (MVP):** adopciones, multi-ciudad, pagos/donaciones, fine-tune propio.

## Flujos UX núcleo (detalle en `docs/ux-flows.md`)
1. **Vi un perrito:** abrir → cámara directa → recorte automático → ubicación automática (editable) → 3 taps de atributos → publicar (sesión anónima). Resultado: candidatos de perdidos similares.
2. **Perdí a mi perrito:** login → 1–5 fotos → nombre, señas, último lugar/fecha → publicar → candidatos inmediatos + alerta de zona + póster/link para WhatsApp.
3. **Buscar con foto:** subir foto → top-k por similitud filtrado por radio/fecha → "¿Es él?" (feedback = dataset futuro) → contactar.
4. **Alerta:** push "un perro parecido a Toby fue visto a 1,2 km hace 20 min" → detalle → confirmar o descartar.
5. **Reencuentro:** marcar reunido → cierra avisos y matches → historia opcional.

## Brand y design system (bake-off obligatorio: skill `ui-workflow`, caso app móvil)
- **Personalidad:** cálida, confiable, urgente sin alarmismo, local. Voz: tuteo boliviano, frases cortas, cero culpa.
- **Jerarquía visual:** la foto del perro manda; estado con color + icono + texto (nunca solo color); distancia y "hace X" en segundo nivel; un CTA primario por pantalla en la zona del pulgar.
- **Semántica de estado:** Perdido / Avistado / En refugio / Reunido, cada uno con color, icono e insignia accesibles (AA).
- **Proceso:** lookup `ui-ux-pro-max` → brief compartido → 2 subagentes Sonnet en paralelo: A = `design-taste-frontend` + skill de dirección, B = `impeccable shape` → cada uno entrega mock HTML en marco de teléfono (home/mapa, publicar avistamiento, resultados de match, detalle de aviso) + mini brand board → publico ambos como Artifacts → decide el CTO (A, B o híbrido) → `stitch-design-taste` genera `docs/DESIGN.md` + tokens (color, tipografía, espaciado, radios, elevación, motion) → opcional `brandkit` para el logo.

## Estructura en Linear
- **Proyecto 1 "Clarita · MVP Piloto Cochabamba"**, milestones:
  - **M0 Fundaciones y validación ML** — monorepo, CI + branch protection, Supabase (schema, RLS, PostGIS, pgvector), set de evaluación con refugios, spike de embeddings + Recall@10, ADRs. Gate go/no-go.
  - **M1 Identidad y design system** — bake-off, brand, tokens, componentes base RN (Button, Card de aviso, Badge de estado, Sheet, Input, EmptyState), iconos (iconify), a11y.
  - **M2 Núcleo MVP** — auth, publicar avistamiento, publicar perdido, pipeline de foto, matching, buscar con foto, lista/mapa, detalle, contacto, "¿Es él?", reunido.
  - **M3 Alertas y confianza** — push por match y zona, suscripciones, moderación (flags, ocultar, rate limit), privacidad (fuzz, EXIF, blur), políticas.
  - **M4 Web pública y lanzamiento piloto** — Next.js: página por aviso con OG, póster PDF/imagen, landing, legales; Sentry, PostHog, TestFlight + Play internal, alianzas con refugios, plan de siembra de datos.
- **Proyecto 2 "Clarita · Post-MVP"**: fine-tune métrico, chat in-app, cuentas de refugio, búsqueda por texto, multi-ciudad, adopciones.
- **Labels:** grupo Área (`mobile`, `web`, `backend`, `ml`, `design`, `infra`, `product`), grupo MoSCoW (`must`, `should`, `could`, `wont`), tipo extra (`spike`, `chore`, `docs`) junto a Feature/Bug/Improvement.
- **Issues:** épica = issue padre por bloque; sub-issues de ≤ 3 días. Prioridad Linear derivada de RICE. Plantilla: Contexto · Historia de usuario · Criterios de aceptación (Dado/Cuando/Entonces) · Notas técnicas · Dependencias (relaciones blocked-by) · Definición de terminado · sección colapsable "Agent notes". Estimado ~60–75 issues.
- **Documentos de Linear en el proyecto:** PRD, Arquitectura + ADRs, Priorización MVP (tabla RICE), Flujos UX, Brand y Design System. Cada uno enlaza al archivo del repo.
- No se crean cycles por MCP (no hay herramienta): queda indicado para que el CTO los active.

## Pasos de ejecución (reglas del CTO)
1. **Repo:** `git init`, README mínimo en `main`, `gh repo create clarita-al-rescate --public`, rama `docs/fundacion`. Repo público: ningún secreto, email ni dato personal en docs.
2. **Plan a disco (regla 8):** este plan como `docs/plan-fundacion.md` + `docs/handoff.md` con sección de reanudación.
3. **Council (regla 6):** `/council` sobre stack + enfoque ML (Supabase vs alternativas, servicio de visión, Next vs Expo web). Sintetizo; si cambia algo, se lo presento al CTO antes de seguir.
4. **Docs (chairman):** `docs/prd.md`, `docs/architecture.md`, `docs/adr/0001…000N` (monorepo, Supabase, visión/embeddings, web Next, maps, auth anónima), `docs/mvp-prioritization.md` (RICE/MoSCoW/Kano), `docs/ux-flows.md`, `docs/brand.md`, `docs/backlog.md` (fuente única de issues).
5. **Bake-off de diseño:** paso de la sección Brand (2 Sonnet en paralelo, Artifacts, el CTO decide). **Punto de parada: espero la elección del CTO.**
6. **DESIGN.md + tokens** con `stitch-design-taste` sobre la ganadora.
7. **Carga en Linear:** subagente Sonnet (general-purpose) lee `docs/backlog.md` y crea labels, proyectos, milestones, épicas, sub-issues, relaciones y documentos. Antes de crear revisa con `list_issues` para no duplicar.
8. **Verifico** (sección siguiente), commit `docs:` sin atribución de IA, push, PR. Sin CI con checks requeridos: **pido confirmación antes de mergear** (regla 4); el issue de CI en M0 lo resuelve.
9. **Handoff + memoria del proyecto** (workspace Linear, repo, mercado, decisiones).

## Verificación
- `list_projects` / `list_milestones`: 2 proyectos, 5 milestones en MVP.
- `list_issues` por milestone: conteo igual a `docs/backlog.md`; muestreo de 10 issues con `get_issue`: proyecto, milestone, labels (área + MoSCoW), prioridad, criterios de aceptación y padre correctos.
- Relaciones blocked-by presentes en la ruta crítica (M0 schema → M2 pipeline → M3 push).
- Documentos de Linear existen y enlazan al repo.
- Los 2 Artifacts del bake-off abren; la decisión del CTO queda registrada en `docs/brand.md` (regla 14).
- `gh pr view` con PR abierto; `git log` sin líneas de atribución de IA.

## Lo no verificado / riesgos
- Recall@10 real con mestizos callejeros: desconocido hasta el spike de M0.
- Costos (Cloud Run/Fly, Supabase, Expo EAS, cuentas de Apple $99/año y Google $25): estimados en el ADR, ningún gasto sin aprobación.
- Ley de datos personales en Bolivia: sin revisión legal; las mitigaciones técnicas (fuzz, blur, EXIF) no reemplazan asesoría.
