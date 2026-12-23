# Plan — Pipeline de fotos y coincidencias (CLA-46 a CLA-49 · M2-06 a M2-09)

Decidido por el agente el 2026-12-23 bajo el objetivo del CTO de avanzar sin pausa; sin aprobación explícita de este plan. Base: [`architecture.md`](architecture.md), [`plan-storage-v1.md`](plan-storage-v1.md), [`plan-esquema-v1.md`](plan-esquema-v1.md) (reglas para M2 y M3), [ADR-0003](adr/0003-vision-embeddings.md).

**Se adelanta al gate M0 (CLA-28).** El gate espera las fotos de Cochabamba. Construir el pipeline ahora no lo decide: `model_version` va en cada fila, y cambiar de modelo o de pesos es una migración más un reproceso. Lo que sí espera al gate es la pantalla "Buscar con foto" (M2-12), como dice el ADR-0003.

## Decisión central: la foto se procesa cuando el aviso se hace público
Antes: un webhook procesaba la foto apenas se subía. Ahora: un trabajo por minuto toma las fotos cuyo aviso ya cerró su tanda de 15 minutos (`private.is_public`). Una sola regla resuelve cuatro cosas:
1. La fecha del archivo público ya no revela la hora real del aviso (hallazgo de CLA-23).
2. Las coincidencias de un avistamiento no salen antes de su retraso: publicar un perdido falso no sirve para seguir perros en tiempo real.
3. No hace falta webhook: el mismo trabajo hace el primer intento y los reintentos (M2-07).
4. Un aviso oculto o cerrado no gasta visión.

Costo: el dueño no ve candidatos al instante por esta vía. Los "candidatos inmediatos" de F1 y F2 salen de `search-by-photo` (M2-12), que consulta con la foto en el momento y no guarda nada.

## Piezas
| Pieza | Qué hace |
|---|---|
| `claim_photos(n)` SQL, solo `service_role` | Toma hasta `n` fotos `pending`/`failed` de avisos públicos con `next_attempt_at <= now()` y `attempts < 5`, con `for update skip locked`. Orden: tanda de 15 min de `next_attempt_at` y después `id` (la derivada tiene fecha pública: en orden de llegada, intercalar fotos propias delataría el minuto de las ajenas). Suma el intento y corre `next_attempt_at` con backoff (5, 15, 60, 240 min: intentos a los 0, 5, 20, 80 y 320 min) **antes** de procesar: si la función muere, el reintento ya está programado |
| Edge Function `process-photo` | La llama el cron. Por foto, en serie: baja el original, llama a `/embed`, sube la derivada a `photos/<uuid>.webp`, llama a `complete_photo`, borra el original |
| `complete_photo(...)` SQL, solo `service_role` | En una transacción: guarda bbox, embedding, `model_version`, `public_path` y estado; crea coincidencias. Devuelve false si la fila ya no existe o ya está `done`, y entonces la función borra la derivada que subió |
| `create_matches(report_id)` SQL, interna | Usa `match_reports`. Si el par existe, sube el score (`greatest`), también si ya está decidido; estado, autor y fecha de la decisión no se tocan (`app_v1`). Salta, sin esperar, los avisos que se están borrando |
| Trigger `reports_rematch` | Al volver un aviso a `active` y no oculto, llama a `create_matches` con el mismo candado que `complete_photo` (diferido al commit) |
| `match_reports(report_id)` SQL, interna | Filtros y score, abajo |
| `pg_cron` + `pg_net` | Un trabajo por minuto que llama a la función **solo si hay fotos listas**. Otro por hora para limpiar Storage según `plan-storage-v1.md`. URL y secreto en Vault |

**Foto sin perro:** ADR-0003 dice avisar y no bloquear. El servicio de visión devuelve `bbox: null` y el embedding de la foto completa, igual que en el benchmark. La foto queda `done`, se publica y participa en coincidencias con el score que le toque. La app puede avisar porque `bbox` es null.

**`rejected`** queda para lo que nunca va a funcionar: 413, 415 y 422 del servicio de visión, u original que ya no existe. No se reintenta, no se publica y el original se borra.

**Fallas pasajeras**, dos clases:
- **General** (401, 403, 429, 503 o sin conexión): no es culpa de la foto. Se corta el lote y se devuelve el intento, con próxima fecha en 15 min.
- **De la foto** (500, 502, tiempo agotado, respuesta inválida y el resto): `failed`, cuenta el intento y el lote sigue; con 2 seguidas se corta.

**Plazo:** a los 7 días una foto `pending` o `failed` pasa a `rejected` en el trabajo por hora y su original (con GPS) se borra. Acota las fallas generales largas y los avisos cerrados u ocultos antes de procesarse.

**El servicio de visión devuelve también la derivada** (WebP en base64, lado mayor ≤ 1080, sin metadatos, ≤ 200 KB): ya tiene la imagen decodificada, y las Edge Functions no traen librería de imágenes.

**Una foto a la vez por llamada:** el servicio atiende una inferencia por instancia. La función procesa su lote en serie, con tiempo límite por foto, y para antes de agotar su propio tiempo.

## Coincidencias
- Pares: `lost` con `sighted` o `sheltered`. `community` no participa: no está perdido.
- Filtros duros: ambos públicos; `public_location` a ≤ 10 km; vistos con ≤ 60 días de diferencia; el avistamiento no es anterior a la pérdida por más de 1 día (la fecha que recuerda el dueño puede fallar); distinto autor; misma `model_version`. Desde `app_v1` las dos `seen_at` van redondeadas a 15 min, en filtros y score, y ya no hay "uno por autor" (porqués en [`plan-app-m2.md`](plan-app-m2.md)).
- Score: `0,7·coseno + 0,2·exp(−d/2 km) + 0,1·exp(−|Δt|/14 días)`, los pesos fijados en el plan del benchmark. **Sin calibrar**, y en Tulum lugar y fecha solos acertaron más en el top 10. Coseno = el máximo entre las fotos de los dos avisos. Sin atributos hasta calibrar.
- Se filtra primero y se ordena exacto; no hay índice vectorial (con filtros devuelve de menos, y el HNSW del esquema v1 se borró). Se guardan los 50 mejores por cálculo y la app muestra 10.
- `matches.score` no sale nunca a la app.

## Trampas
- `pg_net` es asíncrono: el cron no sabe si la función falló. El estado vive en `report_photos`, no en la respuesta.
- La Edge Function valida su propio secreto en tiempo constante; sin él, cualquiera podría dispararla y gastar la cuota de visión.
- Borrar por la API de Storage, nunca con SQL sobre `storage.objects`.
- Al agotar los 5 intentos queda `failed`. La alerta en Sentry llega con M4-05; mientras tanto, las consultas de [`../supabase/README.md`](../supabase/README.md).

## Verificación
pgTAP: permisos (nada ejecutable por la app), reclamo sin duplicados, backoff, tope de intentos, aviso no público no se procesa, cada filtro de coincidencias con un caso a cada lado del límite, idempotencia. Integración local con la imagen real del servicio de visión: foto subida por HTTP como sesión anónima hasta `photo_path` en `search_reports`; caídas simuladas (visión apagada, 500, foto corrupta, fila borrada a mitad). Rendimiento: 10.000 fotos sintéticas, p95 de `match_reports` < 300 ms.
