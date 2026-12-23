# Servicio de visión v1 (CLA-29)

- Fecha: 2026-12-23. Código: `services/vision/app/` (`main.py`, `pipeline.py`), `Dockerfile` (imágenes por digest), CI en `.github/workflows/vision-image.yml`.
- D-FINE-S (`ustc-community/dfine-small-coco` @ `f79e65b5`, modo `animal`, umbral 0,1478) y DINOv2 ViT-S/14 (`timm/vit_small_patch14_dinov2.lvd142m` @ `4610ca14`), en ONNX Runtime CPU. Sin torch en la imagen final. Sin desplegar.

## Contrato
`GET /health` → `{"status":"ok"}`, abierto. `/docs` y `/openapi.json` desactivados.

`POST /embed`: cuerpo = bytes de la imagen (sin multipart ni URL). Cabecera `Authorization: Bearer <VISION_SECRET>`. Sin la variable `VISION_SECRET` el servicio no arranca. Respuesta 200, siempre con la misma forma:

```json
{"bbox":[x0,y0,x1,y1], "score":0.90, "embedding":["384 floats, norma L2 = 1"],
 "model_version":"dinov2-s14@4610ca14+dfine-s@f79e65b5+crop10-v2",
 "width":640, "height":397, "photo":"<WebP en base64>"}
```
- **Sin animal**, `bbox` y `score` son `null` y `embedding` es el de la **foto completa** (mismo preproceso, como en el benchmark). El servicio no rechaza: avisar es cosa de quien llama (ADR-0003).
- `bbox`: caja principal con 10 % de margen, de 0 a 1 sobre la foto **ya girada según EXIF**; `width`/`height` son los de esa foto, no los de `photo`.
- `photo`: la derivada pública. WebP, ya girada, lado mayor ≤ 1080 (nunca se amplía), **≤ 200.000 bytes** (baja la calidad y, si no alcanza, el tamaño), sin EXIF, ICC, XMP ni otros metadatos. La transparencia queda sobre blanco.

| Código | `detail` | Cuándo |
|---|---|---|
| 401 | `unauthorized` | secreto malo o ausente (antes de leer el cuerpo) |
| 413 | `too_large` | cuerpo > 3 MB (se corta al leer) |
| 415 | `unsupported_format` | no es JPEG (incluye MPO), PNG ni WebP, mirando los bytes |
| 422 | `image_too_complex` | JPEG con más de 100 barridos (`FF DA`) o 200 bloques `Exif`, contados en todo el archivo, antes de abrirlo |
| 422 | `image_too_large` | más de 12,5 MP (4032×3024 entra) o un lado > 16.384 px; se mira la cabecera, sin decodificar |
| 422 | `invalid_image` | imagen corrupta o truncada; también un PNG con perfil ICC de más de 1 MB (tope de Pillow) |

`model_version`: `crop10-v2` cubre todo lo que entra al modelo (decodificado, preproceso, recorte); subirlo si cambia. Desde v1 cambió: sin animal se embebe la foto completa, el PNG de 16 bits se escala (salía blanco) y la transparencia va sobre blanco. Con animal en una foto opaca de 8 bits el embedding es el mismo. v1 nunca se desplegó.

## Ejecutar
```
cd services/vision
uv run --group bench python -m bench.export_onnx --out models/   # los .onnx no se versionan
docker build -t clarita-vision .                                  # exporta dentro de la imagen
docker run --memory 1g -p 8080:8080 -e VISION_SECRET=... clarita-vision
```
`uv run pytest` usa los modelos de `models/` si existen; con `VISION_URL` y `VISION_SECRET` prueba un contenedor ya levantado.

## Medido
Máquina de desarrollo x86-64 (16 hilos), compartida con otros procesos (carga indicada en cada caso). **No es Cloud Run.**

**Imagen** (`docker image inspect --format '{{.Size}}'` y `docker run --rm -u 0 IMG du -shx /`): 228 MB comprimida, 444 MiB descomprimida.

**Latencia, RAM y arranque** (`docker run --cpus N --memory 1g`; `/embed` secuencial por HTTP, 3 pasadas de cada grupo; RAM = `/sys/fs/cgroup/memory.peak`; arranque = mediana de 3 desde `docker run`, imagen ya local; carga 5 a 13):

| | 1 CPU | 2 CPU |
|---|---|---|
| Mediana, 10 fotos de ≤ 640 px (máx.) | 596 ms (1031) | 363 ms (485) |
| Mediana, 20 fotos de Tulum 4032×1960 (máx.) | 879 ms (1543) | 659 ms (1120) |
| de ello, la derivada `photo`: ≤ 640 px / Tulum | 27 / 145 ms | 31 / 119 ms |
| `docker run` → `/health` | 1,9 s | 1,7 s |
| `docker run` → primera respuesta de `/embed` | 2,7 s | 2,2 s |
| RAM al arrancar | 212 MiB | 253 MiB |
| RAM pico con las fotos anteriores | 488 MiB | 534 MiB |

La derivada de las fotos de Tulum pesa 83 kB de mediana (máx. 192); en la respuesta, un tercio más por base64. Su coste se midió llamando a `_public_photo` dentro del contenedor, con las mismas CPU.

**Peor caso de RAM** (`--cpus 2 --memory 1g --memory-swap 1g`, contenedor nuevo por caso, 12,5 MP salvo que se diga; 0 OOM):

| Entrada (formato y tamaño del cuerpo) | 1 petición | 12 a la vez |
|---|---|---|
| WebP RGBA con orientación EXIF (0,4 MB) | 451 MiB | 655 MiB |
| WebP RGB ruidoso (3,1 MB) | 451 MiB | 689 MiB |
| JPEG CMYK progresivo (2,9 MB) | 425 MiB | 659 MiB |
| WebP RGBA con ICC de 2,5 MB | 428 MiB | **700 MiB** |
| JPEG con ICC de 2,5 MB | 424 MiB | 625 MiB |
| WebP animado, 2 cuadros | 440 MiB | 622 MiB |
| WebP 762×16383 / 16383×762 | 418 / 431 MiB | 617 / 625 MiB |

Un mismo contenedor con 60 peticiones mezcladas, 12 a la vez: pico **730 MiB**, 465 MiB al terminar. Se procesa una a la vez (cada grande tarda ~1,2 s; la duodécima espera ~14 s). Recomendado: 1 GiB.

**JPEG hostil** (CPU de `_decode`, 1 CPU, en el tope exacto): 100 barridos a 12,5 MP, ~0,8 s con carga 11 a 18 y hasta 1,7 s con carga ~30 (con 200 eran 1,6 a 2,1 s, por eso el tope bajó); un progresivo normal (10 a 18 barridos), 0,15 a 0,25 s. 200 bloques `Exif` en 3 MB, unos 0,2 s.

**Hilos.** ONNX Runtime cuenta los núcleos del host e ignora `--cpus`; el servicio lee `/sys/fs/cgroup/cpu.max`. Misma foto, con / sin ese límite: 1 CPU 923 / 6100 ms; 2 CPU 594 / 3296 ms (carga 14).

**Paridad ONNX contra torch** (`uv run --group bench python -m bench.parity_onnx --tulum ~/datasets/clarita-proxy/tulum/fotos`), 10 fotos fijas + 20 de Tulum: 30 embeddings comparados (28 sobre recorte, 2 sobre la foto completa), 0 desacuerdos; **coseno mínimo 1,000000**, **diferencia máxima de caja 0,001 px**.

El redimensionado del detector está reescrito en numpy porque el de Pillow no es el de torchvision: con Pillow difería en 1 nivel en hasta el 13 % de los píxeles y la paridad caía a coseno 0,963 y 16 px. Cuesta unos 130 ms en 4032×1960 (unos 40 ms en 1600×1200).

## Límites y pendientes
- **El umbral 0,1478 ve animales en paisajes vacíos más de lo medido en COCO** (10 %): al elegir las fotos fijas, 4 de 9 fotos CC0 sin animales dieron caja (puntajes 0,19 a 0,29, cajas chicas). Muestra mínima y no aleatoria; las 2 fotos sin animales de los tests son de las otras 5. En esas fotos no habrá aviso y el embedding sale de un recorte sin perro. Calibrar con fotos de Cochabamba.
- El ICC se descarta sin convertir a sRGB: una foto en Display P3 sale algo menos saturada.
- El filtro no cuenta otros marcadores: un JPEG de 3 MB con 780.000 segmentos diminutos o 3 MB de relleno cuesta 0,9 a 2,1 s de CPU (lineal con el tamaño; el tope es el de 3 MB).
- ONNX Runtime oficial trae **telemetría a Microsoft activada** también en Linux; se apaga con `ORT_DISABLE_TELEMETRY=1` en `app/__init__.py`. Quien importe `onnxruntime` fuera del paquete `app` debe fijarla antes.
- Sin límite de tasa propio: en Cloud Run poner tope de instancias y concurrencia baja (cada petición en espera retiene hasta 3 MB y su turno llega en serie).
- No medido: Cloud Run (arranque en frío real; si expone `cpu.max`), ARM.
- El job `vision-image` no ha corrido en GitHub.
