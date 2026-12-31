# Plan — CLA-23: Storage v1

Pedido en el backlog (M0-06). Base: [ADR-0006](adr/0006-privacidad-y-abuso.md), [ADR-0007](adr/0007-solo-free-tiers.md), [`plan-rls-v1.md`](plan-rls-v1.md).

## Decisiones
| Bucket | Quién escribe | Quién lee | Límite | Tipos |
|---|---|---|---|---|
| `originals` (privado) | la app, solo en `<uid>/<uuid>.<jpg\|png\|webp>` | solo `service_role` | 3 MB | jpeg, png, webp |
| `photos` (público por URL) | solo `service_role` | cualquiera con la URL; nadie lista | 200 KB | webp, jpeg |

1. **Subir primero, después la fila.** `report_photos` solo acepta un `storage_path` que ya existe y es de quien inserta. Así `process-photo` nunca encuentra una fila sin archivo.
2. **Sin leer, reemplazar ni borrar originales desde la app.** La app ya tiene la foto en el teléfono. Borrar = borrar la fila de `report_photos`; un trigger encola los archivos. Una ruta en la cola no se puede volver a usar: para reordenar o reponer una foto se sube otra vez con otro UUID.
3. **Hasta 5 fotos por aviso** con `position` (0 a 4) única: sin carrera entre contar e insertar. La posición 0 es la portada.
4. **Hasta 50 originales vivos por persona** (10 avisos por hora × 5). Lo cuenta un trigger en `storage.objects`, no la política: Storage evalúa la política antes de guardar (o al firmar una URL de subida) e inserta después como superusuario. El mismo trigger descarta `user_metadata`, que el cliente puede llenar con 1 MB por archivo.
5. **HEIC se convierte a JPEG en el teléfono** (M2-05), junto con la compresión. El bucket no acepta HEIC: decodificarlo en el servidor suma una dependencia nativa.
6. **Meta de tamaño de la derivada: 120 KB** (lado mayor 1080 px, WebP); 200 KB es el tope del bucket. 1 GB gratis alcanza para unas 8.000 fotos a 120 KB. Sin medir con fotos reales.
7. La salida pública suma `photo_path` (portada) en `search_reports` y `photo_paths` en `get_report`, solo de fotos ya procesadas.

## Reglas para quien siga
**`process-photo` (M2-06)** — la derivada (WebP ≤ 1080 px, sin metadatos) la genera el servicio de visión y la devuelve en `photo`; la validación de formato y píxeles también es suya.
- `public_path` es un UUID al azar, sin el uid ni el id del aviso (delataría al autor). Borra EXIF.
- **La derivada se sube recién cuando cierra la tanda de 15 min del aviso** (`private.bin15(public_after) + 15 min`). Cualquiera puede leer `created_at` de un objeto público, y subirla enseguida revelaría la hora exacta que CLA-22 oculta.
- El tipo declarado no es confiable (TUS permite omitirlo): detectar el formato por los bytes, aceptar solo jpeg, png y webp, y limitar los píxeles antes de decodificar.
- Borra el original por la API de Storage, nunca con SQL sobre `storage.objects` (dejaría el archivo huérfano). Si el `update` final no encuentra la fila, borra la derivada que acaba de subir.

**Limpieza (M2-07)**
- Vacía `storage_deletions`, salvo fotos citadas en `flags.target_snapshot -> 'photos'` (evidencia), y salvo rutas que una fila viva de `report_photos` use: borrar y volver a insertar la misma ruta a la vez puede pasar el chequeo de `owns_original`.
- Borra originales de más de 24 h **sin fila `pending` o `failed`** (no "sin fila": una resubida tras `done` quedaría para siempre, con su GPS) y derivadas de `photos` que ningún `public_path` cite.
- Comprobar si las subidas TUS a medias caducan en la nube; no cuentan para el tope.

**Otros**
- La alerta al 70 % de la cuota va en el trabajo semanal de backups (CLA-94), que ya se conecta a la base.
- M3-05: unas 7 cuentas al tope llenan 1 GB. No abrir sesiones anónimas en la nube sin CAPTCHA y sin la limpieza de M2-07.
- M3-07 (`trust_v1`): con un aviso oculto el autor no cambia sus fotos y la derivada queda (sigue accesible por URL) hasta que alguien modere; si se confirma el retiro, se borra.

## Verificación (2026-12-23, local)
pgTAP `storage_v1.test.sql` · HTTP contra storage-api: 400 KB sube; 4 MB, SVG, prefijo ajeno, bucket público, sin sesión, sobrescribir y `x-upsert` se rechazan; ni el autor lista o lee originales; la derivada se lee por URL y no se lista. · tope: 60 URL firmadas y 80 subidas en paralelo dejan 50 cada una.

Revisión: `/code-review high` y subagente Opus (veredicto: aprobar con cambios). Aplicado: tope por trigger, metadatos, reuso de rutas en cola, fotos en la copia de la denuncia. Lo demás está en las reglas de arriba.

**No verificado:** que la nube permita crear el trigger sobre `storage.objects` (en local lo crea `postgres`). Si `db push` falla ahí, no se aplica nada de esta migración.
