# Handoff — Clarita al Rescate

## Reanudación (leer primero)
- **Hitos activos:** M0 (solo falta campo y nube), M1 y M2. Planes: app [`plan-app-m2.md`](plan-app-m2.md). Plan del cycle 1: [`plan-cycle-1.md`](plan-cycle-1.md). Plan del esquema: [`plan-esquema-v1.md`](plan-esquema-v1.md).
- **Estado (2026-12-30):** Done: CLA-18 a CLA-23 ([`plan-storage-v1.md`](plan-storage-v1.md)), CLA-26, CLA-29 (sin desplegar: [`ml/servicio-vision.md`](ml/servicio-vision.md)), CLA-32, CLA-34 a CLA-38 y CLA-40. CLA-39: checklist en [`accesibilidad.md`](accesibilidad.md); falta la prueba con lector de pantalla en un teléfono real. CLA-46 a CLA-49 (pipeline de fotos y coincidencias, sin desplegar: [`plan-pipeline-v1.md`](plan-pipeline-v1.md)). Migración `app_v1` lista (publicar, buscar por fecha, decidir coincidencias; [`plan-app-m2.md`](plan-app-m2.md)). CLA-50 y CLA-54 (Cerca y detalle, sin mapa). "Vi un perrito" con sesión anónima y cola sin red (fila 3 del plan de app: CLA-41 en parte, CLA-43, CLA-45; decisiones en [`plan-app-m2.md`](plan-app-m2.md)). Cuenta por código de correo, perfil y WhatsApp privado (fila 4: CLA-41 y CLA-42; correo confirmado obligatorio; tras la revisión: código de 8 dígitos y una sesión de cuenta que se cierra sola no pasa a anónima). "Perdí a mi perrito" (CLA-44, primera mitad de la fila 5: 1 a 5 fotos, cola con reanudación por foto; sin cambios de SQL). Mis avisos: lista, editar, cerrar, reabrir, reunido y borrar (CLA-55, CLA-56); la cola sin red cambió de formato y un envío pendiente del formato viejo se pierde (solo teléfonos de desarrollo). "Perritos parecidos", "¿Es él?" y contacto verificado con WhatsApp (fila 5 del cierre: M2-13, M2-15, M3-11): pedir, aceptar o no, respuesta perdida y cuenta suspendida probados contra la base local; quien deja de estar suspendido tiene que cerrar sesión y volver a entrar. Probado solo en emulador con Expo Go contra Supabase local: **no verificado** en teléfono real, iOS, TalkBack, build propio ni nube. CLA-24 (fotos) queda reemplazado por las fotos de los usuarios ([ADR-0008](adr/0008-evaluacion-con-fotos-de-usuarios.md)); CLA-31 (entrevistas) sigue abierto; kits en [`research/`](research/), validador del set: `cd services/vision && uv run python -m app.eval_set <carpeta>`.
- **Bloqueado, necesita al CTO: la nube.** Las migraciones (todas, CLA-21 en adelante) **no están aplicadas** en `clarita-al-rescate`. Desde el 2026-12-23 hay acceso con un token de la cuenta dueña (`SUPABASE_ACCESS_TOKEN` en `.env.local`; no usar `supabase login`, la máquina tiene otra cuenta). El proyecto está pausado y restaurarlo da 403: un miembro de la organización ya tiene 2 proyectos gratis activos, el máximo. Falta que el CTO libere un cupo y lo restaure; después, `supabase db push --remote`.
- **Hito activo:** cierre del MVP, [`plan-cierre-mvp.md`](plan-cierre-mvp.md): diez filas, un PR por fila. Filas 1, 3 y 5 (perdido, Mis avisos, coincidencias y contacto) hechas. Fila 2 (`trust_v1`: denuncias que ocultan, topes, borrar cuenta, retención, moderación por SQL) lista, sin aplicar en la nube.
- **Antes de publicar en Google Play:** borrar la cuenta ya existe en la base (`delete_account`), falta la pantalla (fila 6). Auth en la nube (confirmación, plantillas, SMTP, límites): lista en [`../supabase/README.md`](../supabase/README.md).
- **ML en curso (pedido del CTO, 2026-12-10):** CLA-25 (protocolo) y CLA-27 (benchmark). Plan: [`plan-benchmark-preliminar.md`](plan-benchmark-preliminar.md). Fase 1 (Sibetan) medida: DINOv2 ViT-S/14 primero, Recall@10 0,67 (0,60–0,76), pero 0,42 con cámara distinta y solo 7 perros. Informe: [`ml/benchmark-preliminar.md`](ml/benchmark-preliminar.md). Detector (CLA-26): D-FINE-S, Apache 2.0, acepta seis clases de animal porque confunde al perro callejero con caballo u oveja; informe [`ml/detector.md`](ml/detector.md). Fase 2 (Tulum, 23 perros) medida: solo con la foto 0,48 (0,31–0,65); solo con lugar y fecha, sin foto, 0,86; los pesos del híbrido quedan sin calibrar. Pendiente del CTO: si CLA-27 se cierra con sets públicos. Datos en `~/datasets/clarita-proxy/`, fuera del repo. El gate M0 (CLA-28) se decide durante el piloto (ADR-0008).
- **CI:** `.github/workflows/ci.yml`, jobs `js`, `python` y `db` (pgTAP), los tres requeridos en `main`. `vision-image.yml` construye y prueba la imagen de visión cuando cambia `services/vision` (no es requerido).
- **Siguiente paso concreto:** seguir [`plan-cierre-mvp.md`](plan-cierre-mvp.md). En curso: `feat/alerts-v1` (fila 4, alertas) y `feat/web` (fila 7, web pública y afiche). Después, fila 6 (denunciar, borrar cuenta, alertas y zona en la app). Cuando se desbloquee la nube: `db push --remote` (nunca `config push`) y prueba como anon.
- **Probar la app en local:** `pnpm db:start`, copiar `apps/mobile/.env.example` a `.env` con la URL y la publishable key de `supabase status`, `adb reverse tcp:55321 tcp:55321` y `npx expo start --android`. Emulador del proyecto: AVD `clarita_dev`; los demás AVD de la máquina son de otros proyectos.
- **Supabase local:** si `db:start` no encuentra la imagen `postgrest:vX`, borrar `supabase/.temp/rest-version` (lo escribe `supabase link`).
- **Verificación:** `pnpm install --frozen-lockfile && pnpm turbo run typecheck lint test build` · `cd services/vision && uv run ruff check . && uv run pytest` · `pnpm db:start && pnpm db:reset && pnpm db:test && pnpm db:types && pnpm db:stop`.

## Fuentes de verdad
| Doc | Qué |
|---|---|
| [`PRODUCT.md`](PRODUCT.md) | Problema, usuarios, alcance, lo que no es, vocabulario y cómo se cambia (reemplaza a `prd.md`) |
| [`PRINCIPLES.md`](PRINCIPLES.md) | Cómo decidir cuando no hay respuesta escrita, en orden |
| [`INVARIANTS.md`](INVARIANTS.md) | Lo que ningún cambio puede romper y qué prueba lo cuida |
| [`../CLAUDE.md`](../CLAUDE.md) | Reglas del repo para agentes: qué leer antes de tocar qué |
| [`architecture.md`](architecture.md) | Sistema, datos, flujos, seguridad |
| [`adr/`](adr/) | Decisiones 0001–0008 |
| [`council-2026-12-09-arquitectura.md`](council-2026-12-09-arquitectura.md) | Council y cambios al plan |
| [`mvp-prioritization.md`](mvp-prioritization.md) | Riesgo primero, RICE, MoSCoW, Kano |
| [`ux-flows.md`](ux-flows.md) | Flujos F1–F6, estados y vacíos |
| [`brand.md`](brand.md) | Marca, voz, decisión del bake-off |
| [`DESIGN.md`](DESIGN.md) | Design system v1: tokens, componentes, anti-patrones |
| [`design/`](design/) | Fuentes del bake-off (A, B) y A v2 iterada |
| [`metricas.md`](metricas.md) | Definición de cada métrica, eventos y qué nunca sale a terceros |
| [`backlog.md`](backlog.md) | Fuente única de los issues de Linear |

## Externos
- Linear: workspace "Clarita al Rescate", team `CLA`. Proyectos: [MVP Piloto Cochabamba](https://linear.app/clarita-al-rescate/project/clarita-mvp-piloto-cochabamba-703472a54ea9) (M0–M4, 16 épicas CLA-2…17, 67 issues CLA-18…84, 44 relaciones blocked-by, 4 docs) y [Post-MVP](https://linear.app/clarita-al-rescate/project/clarita-post-mvp-de32347958c9) (CLA-85…93). Mapeo: M0-nn = CLA-(17+nn), M1 = 32+nn, M2 = 40+nn, M3 = 57+nn, M4 = 71+nn; excepciones agregadas el 2026-12-10: M0-16 = CLA-94, M4-14 = CLA-95.
- Cycles: semanales, activados por el CTO (cycle 1 empieza 2026-12-10). Cycle 1: CLA-18, CLA-19, CLA-20, CLA-24, CLA-31. Cycle 2: CLA-21, CLA-22, CLA-23, CLA-25, CLA-26, CLA-94.
- GitHub: repo público `clarita-al-rescate`.

## Decisiones
- Agente 2026-12-30 (`trust_v1`, **falta que el CTO confirme** P9 a P12 y C11 de [`INVARIANTS.md`](INVARIANTS.md)): 3 denuncias ocultan un aviso; borrar la cuenta borra también la prueba no denunciada; las denuncias duran 90 días; suspender y moderar se hace por SQL. Riesgo aceptado: tres cuentas pueden ocultar avisos ajenos y cada uno se restaura a mano.
- CTO 2026-12-30: pidió documentos que fijen el producto para que no cambie. Quedan `PRODUCT.md`, `PRINCIPLES.md`, `INVARIANTS.md` y `DESIGN.md`; cambiar alcance, principio, invariante o dirección visual pide su aprobación y un ADR. El contenido junta decisiones previas; el orden de los principios lo propuso el agente y **falta que el CTO lo confirme**.
- CTO 2026-12-10: solo free tiers (ADR-0007) · sin keepalive (vigila la pausa él mismo) · Google Play pagado, Apple al final · cycles semanales activos · **autoriza mergear todo PR que pase los gates de revisión**, aunque no haya CI con checks requeridos (excepción a la regla 4 para este proyecto).
- CTO: Expo iOS+Android + web pública · repo público · piloto Cochabamba · Linear workspace propio.
- Council: web pública vía Edge Function (Next.js a post-MVP) · benchmark DINOv2/MegaDescriptor/CLIP con eval realista · `model_version` · privacidad y anti-abuso en MVP.

## Infra (2026-12-10)
- Branch protection en `main` (vía `gh api`): PR obligatorio (0 aprobaciones, 1 dev), checks `js`, `python` y `db` requeridos con `strict`, sin force-push ni borrado. `enforce_admins: false` para que el CTO pueda mergear de emergencia; el agente mergea con `gh pr merge --auto --squash`. Repo: auto-merge y borrado de rama al mergear activados. Revertir: `gh api -X DELETE repos/<owner>/clarita-al-rescate/branches/main/protection`.
- El CTO otorgó el scope `workflow` al token de `gh` (`gh auth refresh -s workflow`) para poder subir workflows.
- Supabase cloud: proyecto `clarita-al-rescate` (Free, sa-east-1) creado por el agente con aprobación del CTO (2026-12-10: "crea el nuevo proyecto, que será usado como prod después"; org confirmada Free por el CTO). Ref y contraseña de BD en `.env.local` de la máquina del CTO (guardarla también en su gestor de contraseñas). Costo: 0.
- Supabase local en puertos 553xx (55321 API, 55322 DB, 55323 Studio): los 543xx están ocupados por otros proyectos de la máquina.

## Costos (decisión del CTO 2026-12-10, ADR-0007)
- Solo free tiers en todo el stack. Supabase Pro descartado. Pausa por inactividad: la vigila el CTO, sin keepalive. Backups propios: M0-16 (CLA-94).
- Google Play: cuenta ya pagada. Apple Developer: al final (M4-14); beta solo Android.
- Ningún gasto ejecutado por el agente.

## No verificado
Recall real del matching · precios actuales de proveedores · APIs/versiones de librerías · normativa boliviana de datos · render real de los canvases de diseño (solo revisión de markup y contrastes calculados) · Codex: no corrió (PR solo de docs, sin diff de código).

## Planes cerrados
- `plan-fundacion.md` — cerrado 2026-12-10 con merge del PR #1 (d443f1d).
  Resultado: backlog MVP en Linear, arquitectura y design system definidos; cambio vs plan aprobado: web pública por Edge Function (council).
