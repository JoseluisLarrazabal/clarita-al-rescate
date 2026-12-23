# Backlog — fuente única para Linear

Formato por issue: `ID · Título` / meta (`labels` · prioridad · estimado en puntos · bloqueado por) / criterios de aceptación. Las épicas son issues padre; sus hijos se listan debajo. Prioridad Linear: 1 Urgent · 2 High · 3 Medium · 4 Low. Estimado: Fibonacci (1, 2, 3, 5, 8).

Supuesto de calendario: 1 dev a tiempo completo + agentes, inicio 2027-01-04.

**Definición de terminado (todas):** PR con revisión según riesgo (CLAUDE.md regla 2) · CI verde · criterios de aceptación verificados con evidencia · docs/handoff actualizado · sin secretos en el repo.

## Proyecto "Clarita · MVP Piloto Cochabamba"

### Milestone M0 — Fundaciones y validación ML (objetivo 2027-01-15)
Gate go/no-go: Recall@10 del mejor modelo en el subconjunto de calle.

#### E0.1 · Repo y plataforma — `infra` · 2
- **M0-01 · Monorepo pnpm + Turborepo** — `infra` `chore` `must` · 2 · 2 pts
  - Estructura `apps/mobile`, `services/vision`, `supabase/`, `packages/shared` (ADR-0001).
  - `pnpm install && pnpm turbo build` pasa en limpio.
- **M0-02 · CI con checks requeridos y branch protection** — `infra` `must` · 1 · 3 pts · bloqueado por M0-01
  - GitHub Actions: typecheck, lint, test, build (JS) + lint/test (Python).
  - Branch protection en `main` con esos checks requeridos y PR obligatorio (habilita auto-merge, regla 4).
- **M0-03 · Proyectos Supabase staging/prod (free) y dev local** — `backend` `infra` `must` · 2 · 2 pts
  - Dev 100 % local con Supabase CLI; en la nube solo staging y prod (2 proyectos, máximo del free tier, ADR-0007).
  - Migraciones versionadas en `supabase/migrations`.
  - Tipos TS generados a `packages/shared`.
- **M0-04 · Esquema v1 de datos** — `backend` `must` · 1 · 5 pts · bloqueado por M0-03
  - Tablas de `docs/architecture.md` con PostGIS, pgvector (HNSW), `model_version`, `public_location`, `public_after`.
  - Seed de desarrollo con 30 avisos ficticios en Cochabamba.
- **M0-05 · RLS v1 con tests de políticas** — `backend` `must` `security` · 1 · 3 pts · bloqueado por M0-04
  - RLS activada en todas las tablas; lectura pública solo por vistas con ubicación aproximada.
  - Tests en CI: anónimo no lee `location` exacta, WhatsApp ni `contact_requests` ajenas.
- **M0-06 · Storage: buckets, paths por usuario y límites** — `backend` `must` · 2 · 2 pts · bloqueado por M0-03
  - Bucket privado de originales y público de derivadas; límite de tamaño y tipo (jpeg/png/webp/heic→jpeg).
  - Política: un usuario solo escribe en su prefijo.
  - Presupuesto free tier: derivadas ≤ 200 KB; originales borrados tras procesar; alerta al 70 % de la cuota de Storage.

- **M0-16 · Backups propios de Supabase (free tier)** — `infra` `backend` `must` · 2 · 1 pt · bloqueado por M0-03
  - Sin keepalive: la pausa por inactividad la vigila el CTO (decisión 2026-12-10).
  - `pg_dump` semanal cifrado de prod, guardado en un repo privado aparte con 90 días de retención; nunca en este repo ni como artifact suyo (es público, ADR-0007).
  - Restauración probada una vez en local con el último dump.

#### E0.2 · Validación ML — `ml` · 1
- **M0-07 · Set de evaluación con refugios y voluntarios** — `ml` `product` `spike` `must` · 1 · 5 pts
  - **Reemplazado (2026-12-23, [ADR-0008](adr/0008-evaluacion-con-fotos-de-usuarios.md)):** se evalúa con las fotos que suban los usuarios.
  - ≥150 perros, ≥2 fotos de días o contextos distintos; ≥40 % fotos de calle; consentimiento de los refugios.
  - Metadatos: id de perro, fecha, lugar aproximado, condiciones (noche, lejos, perfil).
- **M0-08 · Protocolo de evaluación reproducible** — `ml` `spike` `must` · 1 · 3 pts
  - Script que calcula Recall@1/5/10 y mAP con galería de distractores y filtros geo/tiempo simulados.
  - Resultados por subconjunto (calle vs refugio).
- **M0-09 · Detector de perro y recorte** — `ml` `must` · 1 · 3 pts
  - YOLO clase `dog`; umbral de rechazo "sin perro" con tasa de falsos rechazos medida en el set.
- **M0-10 · Benchmark de embeddings** — `ml` `spike` `must` · 1 · 5 pts · bloqueado por M0-07, M0-08, M0-09
  - Compara DINOv2 ViT-S/14, MegaDescriptor y CLIP, con y sin recorte, con y sin score híbrido.
  - Tabla de resultados + latencia CPU por foto en `docs/ml/benchmark-m0.md`.
- **M0-11 · Gate go/no-go de M0** — `ml` `product` `must` · 1 · 1 pt · bloqueado por M0-10
  - Se decide durante el piloto, no antes (ADR-0008).
  - Decisión escrita: modelo elegido o plan B si Recall@10 (calle) < 0,6. Aprobación del CTO registrada.
- **M0-12 · Servicio de visión v1** — `ml` `backend` `must` · 2 · 5 pts · bloqueado por M0-10
  - FastAPI + ONNX Runtime en contenedor; `POST /embed` devuelve bbox, embedding, model_version o `rejected`.
  - Autenticación por secreto compartido; tests con 10 fotos fijas.
- **M0-13 · ADR de hosting del servicio de visión** — `infra` `docs` `must` · 2 · 2 pts · bloqueado por M0-12
  - Cloud Run vs Modal dentro de free tier (ADR-0007): consumo medido a 1.000 y 10.000 fotos/mes frente a la cuota gratis, cold start, límites.

#### E0.3 · Descubrimiento de producto — `product` · 2
- **M0-14 · Entrevistas de descubrimiento** — `product` `must` · 2 · 3 pts
  - 5 dueños que perdieron perro, 2 refugios, 2 admins de grupos de Facebook/WhatsApp de Cochabamba.
  - Síntesis en `docs/research/entrevistas-m0.md` con hallazgos que cambian el backlog.
- **M0-15 · Plan de métricas y eventos** — `product` `should` · 3 · 2 pts
  - Eventos del embudo (publicar, buscar, "Es él", contactar, reunido) y definición de las métricas del PRD.

### Milestone M1 — Identidad y design system (objetivo 2027-01-22)

#### E1.1 · Marca — `design` · 2
- **M1-01 · Bake-off visual y decisión del CTO** — `design` `must` · 1 · 3 pts
  - Dos propuestas (A/B) como canvases; decisión (A, B o híbrido) registrada en `docs/brand.md`.
- **M1-02 · Logotipo, ícono de app y splash** — `design` `must` · 2 · 3 pts · bloqueado por M1-01
  - Isotipo legible a 24 px; ícono adaptativo Android y iOS; splash con tokens.
- **M1-03 · Guía de voz y microcopy es-BO** — `design` `product` `must` · 2 · 2 pts
  - Copys de estados, vacíos, errores, permisos, push y anti-estafa en `docs/brand.md`.

#### E1.2 · Design system — `design` `mobile` · 2
- **M1-04 · DESIGN.md y tokens** — `design` `must` · 1 · 3 pts · bloqueado por M1-01
  - Tokens de color (incluye 4 estados + comunitario), tipografía, espaciado, radios, elevación, motion en `packages/shared/tokens`.
  - Contraste AA verificado para cada par texto/fondo.
- **M1-05 · Tema NativeWind y fuentes** — `mobile` `must` · 2 · 2 pts · bloqueado por M1-04, M0-01
- **M1-06 · Componentes base** — `mobile` `must` · 2 · 8 pts · bloqueado por M1-05
  - Button, IconButton, Input, Chip, StatusBadge, ReportCard, Sheet, EmptyState, Toast, Skeleton.
  - Cada uno con estados (default, pressed, disabled, loading) y accesibilidad (rol, label, 44 pt).
- **M1-07 · Checklist de accesibilidad** — `mobile` `design` `must` · 2 · 2 pts
  - VoiceOver/TalkBack en flujos F1–F3, tamaño de texto dinámico, reduce motion.
- **M1-08 · Navegación base y deep links** — `mobile` `must` · 2 · 3 pts · bloqueado por M0-01
  - Expo Router: tabs Cerca, Buscar, Mis avisos, Alertas + stack; deep link `clarita://a/{id}` y universal links.

### Milestone M2 — Núcleo MVP (objetivo 2027-02-19)

#### E2.1 · Identidad y cuenta — `mobile` `backend` · 2
- **M2-01 · Auth anónima + upgrade a cuenta** — `mobile` `backend` `must` `security` · 1 · 5 pts · bloqueado por M0-05
  - Sesión anónima al abrir; al publicar perdido o contactar, vincular Google/Apple/email sin perder datos.
- **M2-02 · Perfil mínimo y WhatsApp privado** — `mobile` `backend` `must` · 2 · 2 pts · bloqueado por M2-01
  - WhatsApp validado (formato +591), nunca expuesto por vistas públicas.

#### E2.2 · Publicar — `mobile` · 1
- **M2-03 · Flujo "Vi un perrito"** — `mobile` `must` · 1 · 8 pts · bloqueado por M1-06, M2-01
  - F1 de `docs/ux-flows.md`; mediana < 30 s en prueba con 5 personas.
  - Funciona sin red (cola local).
- **M2-04 · Flujo "Perdí a mi perrito"** — `mobile` `must` · 1 · 5 pts · bloqueado por M1-06, M2-01
  - F2 completo, incluida pregunta de verificación y activación de alerta de zona.
- **M2-05 · Subida de fotos robusta** — `mobile` `must` · 2 · 3 pts
  - Compresión en el dispositivo, reintentos, cola offline, progreso visible.

#### E2.3 · Pipeline y matching — `backend` `ml` · 1
- **M2-06 · Edge Function process-photo** — `backend` `must` · 1 · 5 pts · bloqueado por M0-12, M0-04
  - Idempotente por photo_id; guarda bbox, embedding, model_version; estados `done`/`failed`/`rejected`; borra EXIF de la derivada.
  - Reglas de `docs/plan-storage-v1.md`: ruta al azar, subir la derivada al cerrar la tanda pública, validar formato por bytes.
  - Publicar nunca espera a este proceso.
- **M2-07 · Reproceso con pg_cron** — `backend` `must` · 2 · 2 pts · bloqueado por M2-06
  - Reintenta `pending`/`failed` con backoff, máximo 5 intentos; alerta en Sentry al agotar.
  - Limpieza de Storage según las reglas de `docs/plan-storage-v1.md` (CLA-23).
- **M2-08 · Función match_reports** — `backend` `ml` `must` · 1 · 5 pts · bloqueado por M2-06, M0-10
  - kNN HNSW + filtros (radio, Δt, kind compatible) + score híbrido con pesos calibrados en M0.
  - p95 < 300 ms con 10.000 fotos en staging.
- **M2-09 · Generación de matches** — `backend` `must` · 1 · 3 pts · bloqueado por M2-08
  - Al procesar, crea `matches` sugeridos lost↔sighted/sheltered sin duplicados.

#### E2.4 · Descubrir y buscar — `mobile` · 2
- **M2-10 · Cerca: lista de avisos** — `mobile` `must` · 1 · 5 pts · bloqueado por M1-06
  - Orden por distancia y recencia; filtros estado, radio, fecha; paginación; vacío según `ux-flows.md`.
- **M2-11 · Mapa con pines por estado** — `mobile` `must` · 2 · 5 pts · bloqueado por M2-10
  - Solo ubicación aproximada; clustering; pines distinguibles sin color (icono).
- **M2-12 · Buscar con foto** — `mobile` `backend` `must` · 1 · 5 pts · bloqueado por M2-08
  - F3; parecido expresado en palabras, nunca porcentaje crudo.
- **M2-13 · "¿Es él?" con feedback** — `mobile` `backend` `ml` `must` · 1 · 3 pts · bloqueado por M2-12
  - Confirmar/rechazar actualiza `matches`; rechazados se ocultan para ese usuario; pares quedan para entrenamiento.
- **M2-14 · Detalle de aviso** — `mobile` `must` · 1 · 3 pts · bloqueado por M1-06
  - Galería, estado, señas, zona aproximada, acciones (contactar, compartir, reportar).

#### E2.5 · Contacto y cierre — `mobile` `backend` · 2
- **M2-15 · Solicitud de contacto verificada** — `mobile` `backend` `must` `security` · 1 · 5 pts · bloqueado por M2-02
  - F5; el WhatsApp se revela solo con `accepted`; rate limit de solicitudes; copy anti-estafa.
- **M2-16 · Marcar reunido** — `mobile` `backend` `must` · 2 · 2 pts
  - Cierra aviso y matches; invalida OG; historia opcional.
  - Agregar `closed_at` a `reports`, puesta por la base al cambiar `status`: sin ella no se puede medir la métrica norte (`docs/metricas.md`) ni versionar la imagen OG.
- **M2-17 · Mis avisos** — `mobile` `must` · 2 · 3 pts
  - Editar, pausar, cerrar; ver candidatos y solicitudes pendientes.

### Milestone M3 — Alertas y confianza (objetivo 2027-03-05)

#### E3.1 · Alertas — `backend` `mobile` · 2
- **M3-01 · Push tokens y preferencias** — `mobile` `backend` `must` · 1 · 3 pts
  - Registro de token Expo por dispositivo; permiso pedido en contexto (tras publicar).
- **M3-02 · Push por nuevo match** — `backend` `must` · 1 · 3 pts · bloqueado por M2-09, M3-01
  - Al crear match sugerido sobre un `lost`, push al dueño con deep link; agrupa varios en 10 min.
- **M3-03 · Alertas por zona** — `backend` `mobile` `must` · 2 · 5 pts · bloqueado por M3-01
  - Suscripción centro + radio; push de avisos nuevos respetando `public_after` y tope diario.
- **M3-04 · Bandeja de notificaciones in-app** — `mobile` `should` · 3 · 3 pts

#### E3.2 · Moderación y anti-abuso — `backend` · 2
- **M3-05 · Rate limiting** — `backend` `must` `security` · 1 · 3 pts
  - Límites por uid, dispositivo e IP en publicar, buscar y contactar; respuesta clara al usuario.
  - Ya existe el tope de 10 avisos por hora (CLA-22). Faltan `contact_requests` y `flags`: hoy una cuenta puede escribir a todos los avisos `lost`.
  - CAPTCHA antes de activar sesiones anónimas en la nube.
- **M3-06 · Rechazo automático de fotos** — `ml` `backend` `must` · 2 · 3 pts · bloqueado por M2-06
  - Sin perro o contenido inapropiado → `rejected` con mensaje amable.
- **M3-07 · Reportar y ocultar** — `backend` `mobile` `must` · 2 · 5 pts
  - Reportar aviso/usuario con motivo; ocultamiento automático por umbral; cola de revisión.
  - Un aviso oculto no se puede editar (tampoco sus fotos), borrar ni usar para responder solicitudes (hoy sí). Un aviso con solicitudes se borra de forma lógica: hoy el borrado elimina la prueba de la víctima (revisión de CLA-22).
- **M3-08 · Herramienta interna de moderación** — `backend` `should` · 3 · 3 pts
  - Vista mínima para revisar cola, restaurar u ocultar, banear.

#### E3.3 · Privacidad y seguridad — `backend` `security` · 1
- **M3-09 · Ubicación aproximada y retraso público** — `backend` `must` `security` · 1 · 3 pts
  - `public_location` con ruido ~300 m estable por aviso; `public_after` = 30 min en avistamientos (ADR-0006).
- **M3-10 · Difuminado de caras y placas** — `ml` `should` · 3 · 5 pts
- **M3-11 · Copys anti-estafa** — `design` `product` `must` · 2 · 1 pt
- **M3-12 · Legales y borrado de cuenta** — `product` `backend` `must` · 1 · 3 pts
  - Política de privacidad y términos en es-BO; borrado de cuenta y datos desde la app (requisito de stores).
- **M3-13 · Revisión de seguridad previa a beta** — `backend` `security` `must` · 1 · 3 pts
  - RLS, Edge Functions, secretos, storage; `/security-review` + revisión Opus; hallazgos cerrados.
- **M3-14 · Estado "perro comunitario"** — `product` `mobile` `should` · 3 · 2 pts

### Milestone M4 — Web pública y lanzamiento piloto (objetivo 2027-03-19)

#### E4.1 · Web pública y compartir — `web` `backend` · 1
- **M4-01 · Edge Function share con OG** — `backend` `web` `must` · 1 · 5 pts
  - `/a/{id}` HTML con estado vivo, OG con URL versionada por estado, enlaces a app/stores (ADR-0004). Preview correcto en WhatsApp y Facebook.
- **M4-02 · Póster compartible con QR** — `backend` `web` `must` · 2 · 5 pts · bloqueado por M4-01
  - Imagen vertical para estados de WhatsApp y versión A4 imprimible con QR al aviso.
- **M4-03 · Compartir como acción post-publicación** — `mobile` `must` · 1 · 2 pts · bloqueado por M4-01
- **M4-04 · Landing y páginas legales** — `web` `must` · 2 · 3 pts

#### E4.2 · Observabilidad y release — `infra` · 2
- **M4-05 · Sentry en app y funciones** — `infra` `must` · 2 · 2 pts
- **M4-06 · PostHog y embudo** — `product` `must` · 2 · 3 pts · bloqueado por M0-15
- **M4-07 · EAS Build, perfiles y OTA** — `infra` `mobile` `must` · 1 · 3 pts
- **M4-08 · Fichas de stores y cuentas de desarrollador** — `product` `must` · 1 · 3 pts
  - Google Play: cuenta ya pagada; ficha, capturas y declaración de seguridad de datos. Apple queda para M4-14.
- **M4-09 · Beta cerrada Android con 30 personas de Cochabamba** — `product` `must` · 1 · 3 pts · bloqueado por M4-07, M3-13
  - Play internal testing (iOS fuera hasta M4-14); feedback consolidado; bugs críticos cerrados.

#### E4.3 · Lanzamiento piloto — `product` · 1
- **M4-10 · Alianzas locales** — `product` `must` · 1 · 5 pts
  - Acuerdos con ≥2 refugios, ≥3 veterinarias y ≥3 grupos de Facebook/WhatsApp.
- **M4-11 · Siembra de avisos** — `product` `must` · 1 · 3 pts · bloqueado por M4-10
  - ≥150 avisos reales publicados antes de abrir al público.
- **M4-12 · Soporte y moderación humana (4 semanas)** — `product` `must` · 2 · 2 pts
- **M4-13 · Revisión post-lanzamiento** — `product` `must` · 3 · 1 pt
  - Métricas norte y leading a 2 y 6 semanas; decisión sobre PWA/Next.js y siguiente fase.

- **M4-14 · iOS: cuenta Apple, TestFlight y App Store** — `mobile` `product` `must` · 3 · 3 pts · bloqueado por M4-09
  - Al final del MVP, con aprobación del gasto de Apple Developer por el CTO.
  - Build iOS por EAS, TestFlight con el grupo beta, ficha de App Store y revisión aprobada.

## Proyecto "Clarita · Post-MVP"
- **PM-01 · Fine-tune métrico con pares confirmados** — `ml` `could` · 3
- **PM-02 · Chat in-app con relay** — `mobile` `backend` `could` · 4
- **PM-03 · Cuentas de refugio** — `product` `backend` `should` · 3
- **PM-04 · Búsqueda por texto (CLIP)** — `ml` `could` · 4
- **PM-05 · Expansión multi-ciudad** — `product` `wont` · 4
- **PM-06 · Adopciones** — `product` `wont` · 4
- **PM-07 · Web Next.js con SEO** — `web` `could` · 4
- **PM-08 · Gamificación de voluntarios** — `product` `could` · 4
- **PM-09 · Importador de grupos de Facebook (con permiso)** — `product` `could` · 4
