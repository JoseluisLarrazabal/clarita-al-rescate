# Servicio de visión v1 (CLA-29)

- Fecha: 2026-12-23. Código: `services/vision/app/` (`main.py`, `pipeline.py`), `Dockerfile`, CI en `.github/workflows/vision-image.yml`.
- D-FINE-S (`ustc-community/dfine-small-coco` @ `f79e65b5`, modo `animal`, umbral 0,1478) y DINOv2 ViT-S/14 (`timm/vit_small_patch14_dinov2.lvd142m` @ `4610ca14`) sobre el recorte principal, en ONNX Runtime CPU. Sin torch en la imagen final. Sin desplegar.

## Contrato
`GET /health` → `{"status":"ok"}`, abierto. `/docs` y `/openapi.json` desactivados.

`POST /embed`: cuerpo = bytes de la imagen (sin multipart ni URL). Cabecera `Authorization: Bearer <VISION_SECRET>`. Sin la variable `VISION_SECRET` el servicio no arranca.

```json
{"status":"ok","bbox":[x0,y0,x1,y1],"score":0.90,"embedding":["384 floats, norma L2 = 1"],
 "model_version":"dinov2-s14@4610ca14+dfine-s@f79e65b5+crop10-v1","width":640,"height":397}
{"status":"rejected","reason":"no_dog","model_version":"…","width":640,"height":427}
```
`bbox`: caja principal con 10 % de margen, de 0 a 1 sobre la foto **ya girada según EXIF**; `width`/`height` son los de esa foto.

| Código | `detail` | Cuándo |
|---|---|---|
| 401 | `unauthorized` | secreto malo o ausente (antes de leer el cuerpo) |
| 413 | `too_large` | cuerpo > 3 MB (se corta al leer) |
| 415 | `unsupported_format` | no es JPEG (incluye MPO), PNG ni WebP, mirando los bytes |
| 422 | `image_too_large` | más de 25 MP o un lado > 16.384 px (se mira la cabecera, sin decodificar) |
| 422 | `invalid_image` | imagen corrupta o truncada |

`model_version` debe subir `crop10-v1` si cambia el preproceso, el recorte o el umbral.

## Ejecutar
```
cd services/vision
uv run --group bench python -m bench.export_onnx --out models/   # los .onnx no se versionan
docker build -t clarita-vision .                                  # exporta dentro de la imagen
docker run -p 8080:8080 -e VISION_SECRET=... clarita-vision
```
`uv run pytest` usa los modelos de `models/` si existen; con `VISION_URL` y `VISION_SECRET` prueba un contenedor ya levantado.

## Medido
Máquina de desarrollo x86-64 (16 hilos), compartida con otros procesos (carga 3 a 6 durante la tabla). **No es Cloud Run.**

**Imagen** (`docker image inspect --format '{{.Size}}'` y `docker run --rm -u 0 IMG du -shx /`): 228 MB comprimida, 444 MiB descomprimida (modelos 126 MiB, dependencias 187 MiB).

**Latencia, RAM y arranque** (`docker run --cpus N`; `/embed` secuencial por HTTP, 3 pasadas de cada grupo de fotos; RAM = `cat /sys/fs/cgroup/memory.peak`; arranque = mediana de 3, desde `docker run`, con la imagen ya local):

| | 1 CPU | 2 CPU |
|---|---|---|
| Mediana, 10 fotos de ≤ 640 px (máx.) | 518 ms (889) | 318 ms (437) |
| Mediana, 20 fotos de Tulum 4032×1960 (máx.) | 706 ms (1033) | 550 ms (733) |
| `docker run` → `/health` | 1,6 s | 1,5 s |
| `docker run` → primera respuesta de `/embed` | 2,2 s | 1,8 s |
| RAM al arrancar | 209 MiB | 225 MiB |
| RAM pico con las fotos anteriores | 522 MiB | 537 MiB |

**Peor caso de RAM** (2 CPU): una foto de 25 MP, 542 MiB; una de 1525×16384, 646 MiB; 6 de 25 MP a la vez, **763 MiB** (se procesan de a una; la última tardó 6,2 s y `/health` respondió en 1 ms durante la carga). Recomendado: 1 GiB.

**Hilos.** ONNX Runtime cuenta los núcleos del host e ignora `--cpus`; el servicio lee `/sys/fs/cgroup/cpu.max`. Misma foto, con / sin ese límite: 1 CPU 923 / 6100 ms; 2 CPU 594 / 3296 ms (carga 14, por eso no comparan con la tabla).

**Paridad ONNX contra torch** (`uv run --group bench python -m bench.parity_onnx --tulum ~/datasets/clarita-proxy/tulum/fotos`), 10 fotos fijas + 20 de Tulum: 28 con caja en ambos y 2 sin animal en ambos, 0 desacuerdos; **coseno mínimo 1,000000**, **diferencia máxima de caja 0,001 px**.

El redimensionado del detector está reescrito en numpy porque el de Pillow no es el de torchvision: con Pillow difería en 1 nivel en hasta el 13 % de los píxeles y la paridad caía a coseno 0,963 y 16 px. Cuesta unos 130 ms en 4032×1960 (unos 40 ms en 1600×1200).

## Límites y pendientes
- **El umbral 0,1478 acepta paisajes vacíos más de lo medido en COCO** (10 %): al elegir las fotos fijas, el detector vio "animal" en 4 de 9 fotos CC0 sin animales (puntajes 0,19 a 0,29, cajas chicas). Muestra mínima y no aleatoria; las 2 fotos sin animales de los tests son de las 5 rechazadas. Calibrar con fotos de Cochabamba.
- ONNX Runtime oficial trae **telemetría a Microsoft activada** también en Linux; se apaga con `ORT_DISABLE_TELEMETRY=1` en `app/__init__.py`. Quien importe `onnxruntime` fuera del paquete `app` debe fijarla antes.
- Sin límite de tasa propio: en Cloud Run poner tope de instancias y concurrencia baja (cada petición en espera retiene hasta 3 MB).
- No medido: Cloud Run (arranque en frío real, con descarga de imagen; si expone `cpu.max`), ARM.
- El job `vision-image` no ha corrido en GitHub.
