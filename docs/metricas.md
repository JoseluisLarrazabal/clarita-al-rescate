# Métricas y eventos (CLA-32 · M0-15)

Define cómo se mide cada métrica del [PRD](prd.md). Regla: **si la base ya lo sabe, se calcula con SQL; un evento se crea solo para lo que pasa en el teléfono.** Menos eventos es menos cuota de PostHog (ADR-0007) y menos datos personales fuera de Supabase.

## Métricas
| Métrica | Definición exacta | Fuente |
|---|---|---|
| **Norte: reencuentros por mes** | avisos `lost` o `sheltered` que pasan a `reunited` en el mes, sin contar los ocultos por moderación | SQL. **Falta la columna**: `reports` no guarda cuándo cambió el estado. La agrega M2-16 (`closed_at`, la pone la base) |
| Perdidos con candidato en 72 h | avisos `lost` publicados hace más de 72 h con al menos un `match` en `confirmed` y `decided_at` ≤ `created_at` + 72 h, sobre el total de `lost` publicados hace más de 72 h | SQL |
| Tiempo para publicar un avistamiento | mediana de `duration_ms` de `report_published` con `kind = sighted`; meta < 30 s. Los publicados sin red cuentan hasta que la persona toca "Publicar", no hasta que se suben | evento |
| Avistamientos por semana en la zona piloto | avisos `sighted` por semana, por `created_at`, sin ocultos | SQL |
| Contactos aceptados | `contact_requests` en `accepted` sobre las decididas; aparte, % sin decidir después de 48 h | SQL |
| Fotos rechazadas | `report_photos` en `rejected` sobre procesadas | SQL |
| Denuncias por 100 avisos | denuncias sobre avisos publicados en el mismo período | SQL |
| Sesiones sin cierre inesperado | ≥ 99,5 % | Sentry |

"Reencuentro" es lo que declara quien publicó. No se puede comprobar: se informa siempre como "reencuentros declarados".

## Embudo
| Paso | Evento | Propiedades |
|---|---|---|
| Empieza a publicar | `report_started` | `kind` |
| Publica | `report_published` | `kind`, `photos`, `duration_ms`, `offline` |
| Busca con foto | `photo_search_done` | `results` (cantidad), `radius_km` |
| Decide sobre un candidato | `match_decided` | `decision` (`confirmed`·`rejected`), `rank` (posición en la lista) |
| Pide contacto | `contact_requested` | `has_question` |
| Comparte | `report_shared` | `channel` (`whatsapp`·`other`), `kind` |
| Permiso del sistema | `permission_answered` | `permission` (`camera`·`location`·`push`), `granted` |

Aceptar un contacto y marcar reunido no llevan evento: están en la base.
`rank` es la señal más barata de si el orden de candidatos sirve: si "Es él" cae casi siempre en los primeros 3, el modelo ayuda.

## Qué nunca sale a PostHog ni a Sentry
Ubicación (ni aproximada), WhatsApp, correo, nombre del perro o de la persona, textos libres, fotos ni sus rutas, id de aviso. Tampoco autocaptura, grabación de sesión ni la IP. El identificador es uno al azar por instalación, **no** el uid de Supabase: así un dato de PostHog no se puede cruzar con un aviso.

## Lectura
- Semanal durante el piloto (M4-12), con las consultas SQL guardadas en el repo cuando existan datos.
- Con menos de 30 casos en una celda se informa el número crudo, no el porcentaje.
- Revisión de fondo a las 2 y 6 semanas (M4-13).

## No verificado
Cuota gratuita vigente de PostHog y cómo desactivar la IP y la autocaptura en su SDK de React Native: se comprueba en M4-06.
