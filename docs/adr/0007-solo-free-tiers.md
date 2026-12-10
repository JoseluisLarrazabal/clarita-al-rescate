# ADR-0007 — Solo free tiers en todo el stack

- Estado: aceptado · 2026-12-10 · decisión del CTO
- Contexto: presupuesto cero para infraestructura durante el piloto. La cuenta de Google Play ya está pagada; la de Apple se compra al final.
- Decisión: cada servicio se usa en su plan gratuito. Ningún gasto recurrente sin nueva decisión del CTO.

| Servicio | Plan | Límite que más pesa (verificar en la página oficial al implementar) | Mitigación |
|---|---|---|---|
| Supabase | Free | Pausa tras ~7 días sin actividad; sin backups; 2 proyectos activos; ~500 MB BD, ~1 GB Storage | Pausa: la vigila el CTO, sin keepalive automático (decisión 2026-12-10); `pg_dump` semanal cifrado en un **repo privado aparte** (ver corrección abajo); dev en local (CLI); **un solo proyecto en la nube** (`clarita-al-rescate`, sa-east-1) porque la org ya usa el otro cupo free (actualización 2026-12-10, ver abajo); fotos derivadas ≤ 200 KB y originales borrados tras procesar |
| Servicio de visión | Cloud Run free tier (candidato principal) o Modal con crédito gratis | Cuota mensual de CPU/requests; cold start | Scale-to-zero, imagen ONNX pequeña, inferencia asíncrona (el cold start no bloquea) |
| Expo / EAS | Free | Builds por mes limitados y cola lenta | Builds solo en release; desarrollo con Expo Go / dev client local |
| Expo Push | Gratis | — | — |
| Sentry | Developer (free) | Eventos por mes | Sample rate bajo en prod |
| PostHog | Free | Eventos por mes | Solo eventos del embudo |
| GitHub Actions | Gratis (repo público) | — | — |
| Mapas | react-native-maps con SDK nativo | Google Maps SDK móvil: verificar condiciones de uso sin costo | Alternativa MapLibre + tiles OSM si cambia |
| Google Play | Cuenta ya pagada | — | — |
| Apple Developer | No se compra hasta el final | Sin iOS en beta | Beta solo Android; iOS en un issue al final de M4 |

- Riesgo aceptado: un free tier puede cambiar condiciones o quedarse corto si el piloto crece. Señal de alarma: uso > 70 % de cualquier cuota (revisar mensual en M4-13).
- El CTO descartó Supabase Pro. El chairman advirtió del riesgo de pausa y de la falta de backups. El CTO asume la pausa (la vigila; el piloto tendrá uso continuo) y no quiere keepalive automático; los backups propios se mantienen (M0-16).
- Revertir: subir de plan es un cambio de facturación, sin cambio de arquitectura.

## Actualización 2026-12-10 — un proyecto Supabase en la nube
- Hallazgo: la organización Supabase del CTO ya tiene otro proyecto free activo, y el free tier permite 2 activos. Solo cabe uno para Clarita.
- Decisión del CTO (2026-12-10): crear un proyecto, `clarita-al-rescate` (Free, sa-east-1, São Paulo), "que será usado como prod después". Hasta la beta hace de staging; dev sigue en local.
- Consecuencia: antes de abrir la beta (M4) hay que separar staging de prod: pausar el otro proyecto de la org, o pasar staging a local + preview. Se decide en M4.
- Project ref y contraseña de BD: solo en `.env.local` (ignorado por git) en la máquina del CTO. Nunca en el repo público.
- Revertir: borrar el proyecto desde el dashboard (sin datos todavía).

## Corrección 2026-12-10 — dónde van los backups
- Error original: se dijo que los `pg_dump` irían como artifact "privado" de GitHub Actions. En un repo público los artifacts los puede descargar cualquier persona con cuenta de GitHub; el cifrado habría sido la única barrera sobre ubicaciones y teléfonos.
- Corrección: el dump cifrado va a un **repositorio privado aparte** (gratis), nunca como artifact de este repo. Se implementa en CLA-94. No se llegó a generar ningún backup.
- Detectado por la revisión de seguridad del esquema (CLA-21).
- **Límite de Storage:** 1 GB gratis son unas 5.000 fotos de 200 KB. CLA-23 define un tamaño menor.
