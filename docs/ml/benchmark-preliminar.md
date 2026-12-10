# Benchmark preliminar de embeddings (CLA-25, CLA-27)

- Fecha: 2026-12-10. Protocolo fijado antes de ver resultados: [`plan-benchmark-preliminar.md`](../plan-benchmark-preliminar.md). Datos: [`research/set-provisional.md`](../research/set-provisional.md).
- **Preliminar. No decide el gate M0** (ADR-0003): el set es de otro país, con cámaras fijas y 39 perros evaluables.
- Código: `services/vision/app/eval_metrics.py` (métricas, solo numpy) y `services/vision/bench/run_benchmark.py`. Resultados: `services/vision/bench/results/preliminar-sibetan.json`.

## Lectura en tres líneas
1. Con el fondo constante (misma cámara) DINOv2 pone al perro correcto primero el 51 % de las veces contra 15 % del histograma de color: sí reconoce perros, no solo fondos.
2. Con otra cámara, que es el caso real de la app, R@10 es 0,42 con solo 7 perros (IC 0,17–0,68): **el 0,67 de la tabla principal no debe citarse como rendimiento esperado en la app**.
3. Todo es preliminar: 39 perros, una semana, un pueblo de Indonesia, fotos recortadas. No decide el gate M0.

## Montaje
- **Ítem de galería** = una pasada de Sibetan con hasta 5 fotos repartidas de forma pareja (todas las pasadas tienen 5 a 10 fotos, así que siempre son 5). **Consulta** = la foto del medio de otra pasada. **Puntaje** = máximo coseno. La pasada de la consulta se excluye siempre de la galería.
- 223 pasadas, 59 perros; 39 perros tienen ≥ 2 pasadas. 203 consultas tienen algún positivo y dan **1.468 pares** (consulta, positivo).
- **Recall@k con un solo positivo**: por cada par se quitan de la galería las demás pasadas del perro. Promedio **macro** (cada perro pesa igual). IC 95 % por bootstrap sobre perros (2.000 remuestreos, semilla 0). Se reporta también el micro (por par). mAP con todos los positivos.
- **Empates**: pesimistas (todo ítem empatado con el positivo cuenta por delante). Puntajes constantes dan Recall 0, no 1 (hay test).
- Ninguna pasada mezcla cámaras (verificado en las 223). Cámara = `C\d+` del nombre del archivo.
- **Azar teórico** para Recall@10: 0,0457 en la galería (a); 0,0106 en (b); 0,196 con 50 distractores; 0,099 con 100.
- Máquina: CPU, 16 hilos lógicos, `torch.get_num_threads() = 8` en la medición. Latencia (última corrida, la del JSON) = mediana de 50 corridas (5 de calentamiento), 1 foto, preproceso + forward, medida al final del cálculo de cada modelo en la misma corrida.

## Preproceso de cada modelo (verificado contra su ficha)
| Modelo | Preproceso usado | Fuente |
|---|---|---|
| DINOv2 ViT-S/14 | Resize 256 bicúbico, CenterCrop 224, media/desv. ImageNet. Se carga con `img_size=224` (se interpolan los embeddings de posición) | Evaluación estándar del repo DINOv2. **Ojo:** el `pretrained_cfg` de timm usa 518 px; elegimos 224 por CPU y por ser la receta del repo original |
| MegaDescriptor-T-224 | Resize **(224, 224)**, ToTensor, **media 0,5 / desv. 0,5** | Ficha de BVRA (usa `T.Resize(224)`; forzamos cuadrado porque la red es de entrada fija y las fotos no son cuadradas) |
| MegaDescriptor-L-384 | Resize (384, 384), ToTensor, media 0,5 / desv. 0,5 | Ficha de BVRA, igual |
| CLIP ViT-B/32 | Resize 224 bicúbico, CenterCrop 224, media/desv. de CLIP (0,481 / 0,458 / 0,408; 0,269 / 0,261 / 0,276) | `open_clip_config.json` de `timm/vit_base_patch32_clip_224.openai` |

El `pretrained_cfg` de MegaDescriptor en timm dice media/desv. ImageNet y `crop_pct` 0,9; **no lo usamos**, seguimos la ficha (0,5/0,5, sin recorte). No se probó la variante ImageNet: no se cambian ajustes mirando resultados. Los embeddings son: token CLS (DINOv2), pooling medio (MegaDescriptor), `encode_image` (CLIP). La cache de cada modelo guarda la receta exacta (repo, commit de los pesos, preproceso) y se descarta si cambia.

Las fotos de Sibetan son pequeñas (mediana ≈ 87 × 83 px): todos los modelos las agrandan a 224 o 384.

## Licencias (de las fichas, 2026-12-10)
| Modelo | Licencia |
|---|---|
| DINOv2 ViT-S/14 | Apache-2.0. README de facebookresearch/dinov2, sección License: "DINOv2 code and model weights are released under the Apache License 2.0" (revisado 2026-12-10). La ficha de timm también dice `apache-2.0`; solo su `pretrained_cfg` dice `cc-by-nc-4.0` y se descarta |
| MegaDescriptor T-224 y L-384 | Ficha `BVRA/...`: `license: cc-by-nc-4.0` (**no comercial**). El `pretrained_cfg` dice `"license": "mit"`. Se asume lo estricto: no comercial |
| CLIP ViT-B/32 | Ficha del espejo timm: `license: apache-2.0`; repo OpenAI/CLIP: MIT |

## Resultado principal (galería a: solo Sibetan; 1.468 pares, 39 perros)
| Modelo | Dim | Lat. CPU (ms/foto) | R@1 | R@5 | R@10 (IC 95 %) | mAP |
|---|---|---|---|---|---|---|
| Azar (teórico R@10 = 0,046) | 64 | n/a | 0,004 | 0,032 | 0,051 (0,027–0,083) | 0,041 |
| Histograma HSV | 128 | 0,2 | 0,064 | 0,183 | 0,232 (0,158–0,311) | 0,171 |
| **DINOv2 ViT-S/14** | 384 | 39,4 | **0,281** | **0,522** | **0,673 (0,595–0,755)** | **0,466** |
| MegaDescriptor-T-224 | 768 | 43,6 | 0,149 | 0,331 | 0,456 (0,367–0,548) | 0,299 |
| MegaDescriptor-L-384 | 1536 | 790,3 | 0,215 | 0,395 | 0,551 (0,462–0,646) | 0,375 |
| CLIP ViT-B/32 | 512 | 47,3 | 0,179 | 0,318 | 0,408 (0,309–0,519) | 0,309 |

Recall macro. El mAP macro tiene IC en el JSON (p. ej. DINOv2 0,389–0,543). Los micro están en el JSON (DINOv2 R@10 micro 0,577: los perros con muchas pasadas rinden menos).
Con estos IC, DINOv2 (0,595–0,755) queda por encima del histograma (0,158–0,311), de MegaDescriptor-T (0,367–0,548) y de CLIP (0,309–0,519) sin solapar; contra MegaDescriptor-L (0,462–0,646) los IC se solapan. MegaDescriptor-T, L y CLIP superan al azar y al histograma en R@10; CLIP solo roza el borde del IC del histograma.

## Variantes de galería (Recall macro; mAP al final)
| Modelo | (b) +723 YT-BB: R@1 / R@5 / R@10 (IC) / mAP | (c) 50 distractores: R@1 / R@5 / R@10 / mAP | (c) 100 distractores: R@1 / R@5 / R@10 / mAP |
|---|---|---|---|
| Azar | 0,001 / 0,004 / 0,005 (0,001–0,010) / 0,010 | 0,016 / 0,103 / 0,202 / 0,137 | 0,006 / 0,048 / 0,102 / 0,077 |
| HSV | 0,061 / 0,143 / 0,201 (0,130–0,279) / 0,137 | 0,246 / 0,526 / 0,666 / 0,467 | 0,177 / 0,415 / 0,540 / 0,367 |
| DINOv2 | 0,281 / 0,520 / 0,670 (0,592–0,753) / 0,461 | 0,679 / 0,932 / 0,984 / 0,855 | 0,563 / 0,865 / 0,944 / 0,774 |
| Mega-T | 0,148 / 0,328 / 0,447 (0,359–0,537) / 0,290 | 0,477 / 0,810 / 0,924 / 0,703 | 0,370 / 0,695 / 0,822 / 0,602 |
| Mega-L | 0,215 / 0,393 / 0,529 (0,435–0,632) / 0,369 | 0,564 / 0,903 / 0,966 / 0,784 | 0,449 / 0,803 / 0,917 / 0,687 |
| CLIP | 0,179 / 0,318 / 0,406 (0,308–0,517) / 0,308 | 0,462 / 0,820 / 0,962 / 0,703 | 0,363 / 0,668 / 0,830 / 0,594 |

- (b): añadir 723 distractores de YT-BB-Dog casi no mueve el Recall: los perros de YouTube son fáciles de separar de los de Sibetan (otro fondo y luz), así que no endurecen la galería.
- (c): por cada consulta se sortean 50 o 100 negativos (de Sibetan de otros perros y YT-BB) y se promedian **20 semillas fijas** (1000–1019). La desviación entre semillas está en el JSON (≤ 0,036). Aquí el azar vale 0,196 y 0,099 en R@10, y el histograma ya llega a 0,67 y 0,54: con galerías chicas casi todo "funciona". (c) simula el filtro por zona y fecha, pero con la pregunta equivocada si la galería real es difícil: los distractores son al azar, no vecinos parecidos.

## Desgloses sobre la galería (a), por par (consulta, positivo)
Noche = brillo medio (gris 0–255) **< 65**, umbral fijado antes de mirar el Recall: el histograma de brillo de las 1.755 fotos es bimodal (pico en 40–50, valle en 60–70, pico en 90–150). Ítem positivo = brillo medio de sus 5 fotos; consulta = su foto.

| Celda | Pares | Perros |
|---|---|---|
| consulta día, positivo día | 1.224 | 35 |
| noche–noche | 124 | 6 |
| consulta día, positivo noche | 57 | 6 |
| consulta noche, positivo día | 63 | 7 |
| misma cámara | 1.426 | 37 |
| distinta cámara | 42 | 7 |

R@1 / R@5 / R@10 macro (IC 95 % de R@10) por celda. Azar R@10 ≈ 0,046 en todas.

| Modelo | día–día | noche–noche | día→noche | noche→día | misma cámara | distinta cámara |
|---|---|---|---|---|---|---|
| DINOv2 | .28/.52/.67 (.57–.76) | .32/.70/.76 (.67–.88) | .11/.21/.31 (.10–.53) | .09/.32/.54 (.31–.77) | .31/.59/.72 (.65–.80) | .06/.16/.42 (.17–.68) |
| Mega-T | .12/.31/.45 (.35–.55) | .44/.66/.75 (.62–.88) | .14/.23/.31 (.06–.62) | .09/.21/.34 (.16–.51) | .17/.37/.50 (.40–.60) | .03/.21/.26 (.04–.53) |
| Mega-L | .21/.37/.53 (.43–.63) | .36/.63/.75 (.58–.91) | .11/.25/.28 (.08–.49) | .07/.16/.27 (.14–.40) | .25/.45/.59 (.49–.68) | .01/.09/.26 (.04–.54) |
| CLIP | .19/.30/.38 (.27–.49) | .22/.56/.68 (.47–.89) | .04/.11/.19 (.05–.36) | .03/.12/.24 (.10–.38) | .18/.35/.44 (.33–.56) | .10/.11/.18 (.07–.30) |
| HSV | .09/.22/.27 (.18–.36) | .20/.30/.44 (.22–.69) | .04/.09/.14 (.00–.33) | .03/.05/.11 (.02–.21) | .09/.20/.25 (.17–.35) | .00/.07/.07 (.00–.21) |

Lectura (solo lo que sostienen los IC):
- Cruzar día y noche baja la estimación de R@10 en todos los modelos (DINOv2 0,67 → 0,31–0,54), pero las celdas tienen 6–7 perros y casi todos los IC se solapan: es un indicio, no una conclusión. En R@1 MegaDescriptor-T no baja de día a noche (0,12 → 0,14).
- Misma cámara es el 97 % de los pares. **Distinta cámara tiene solo 42 pares y 7 perros**: el IC de R@10 de DINOv2 (0,17–0,68) no permite concluir cuánto ayuda el fondo, solo que R@1 cae de 0,31 a 0,06.
- Noche–noche rinde igual o mejor que día–día en varios modelos, pero con 6 perros no es concluyente.

## Galería (d) misma cámara (exploratorio, no estaba en el plan)
Se añadió **después de ver los resultados**. Para los pares cuyo positivo comparte cámara con la consulta, los candidatos son solo de esa cámara (fondo constante para todos). 1.426 pares, 37 perros. R@10 teórico al azar = 0,459 (macro; pocos candidatos por cámara).

| Modelo | R@1 | R@5 | R@10 (IC 95 %) |
|---|---|---|---|
| Azar | 0,086 | 0,292 | 0,438 (0,338–0,546) |
| HSV | 0,149 | 0,412 | 0,578 (0,480–0,688) |
| **DINOv2** | **0,511** | **0,793** | **0,883 (0,834–0,931)** |
| Mega-T | 0,343 | 0,653 | 0,797 (0,724–0,868) |
| Mega-L | 0,406 | 0,678 | 0,827 (0,754–0,900) |
| CLIP | 0,309 | 0,570 | 0,768 (0,697–0,842) |

## Diferencia pareada DINOv2 menos otro modelo (galería a, exploratorio)
Bootstrap sobre perros, con el mismo remuestreo de perros para ambos modelos (2.000, semilla 0). Diferencia macro (IC 95 %):

| Contra | R@1 | R@10 |
|---|---|---|
| HSV | +0,217 (0,140 a 0,301) | +0,441 (0,340 a 0,545) |
| Mega-T | +0,132 (0,060 a 0,220) | +0,217 (0,133 a 0,305) |
| Mega-L | +0,066 (−0,036 a 0,165) | +0,122 (0,043 a 0,207) |
| CLIP | +0,102 (0,024 a 0,180) | +0,265 (0,162 a 0,366) |

DINOv2 supera a todos en R@10 con IC que excluyen 0; en R@1 contra Mega-L el IC incluye 0.

## Comprobaciones
- **Azar**: R@10 aleatorio 0,051 (IC 0,027–0,083) contra el valor teórico 0,046. En (b) 0,005 contra 0,011; en (c) 0,202 contra 0,196 y 0,102 contra 0,099.
- **Consulta fuera de la galería**: `q_self` excluye la pasada de la consulta en todas las galerías (test `test_query_own_pass_is_excluded`); ninguna foto de la consulta puede aparecer en sus candidatos.
- **Mirada manual a DINOv2** (6 casos, 3 aciertos y 3 fallos al azar, montaje en el scratchpad de la sesión): los aciertos son la misma cámara, el mismo fondo y la misma luz, con el perro en una pose parecida. Los fallos: pose distinta (de pie contra echado), consulta oscura o borrosa contra positivo diurno, y perros distintos del mismo color (café/beige). En un fallo el primer resultado es otro perro de patrón blanco y negro casi idéntico al de la consulta (dog 3 y dog 31): puede ser un perro parecido o una identidad partida en el GT; no se verificó. Algunas fotos traen texto de fecha incrustado abajo.
- **Determinismo**: dos corridas completas dieron métricas idénticas (JSON comparado sin latencias). **La segunda corrida usó la cache de embeddings**: prueba el determinismo de las métricas, no el de los embeddings. Para estos se recalcularon 20 fotos al azar por modelo (lote de 1) y se comparó con la cache: coseno mínimo > 0,99999 en los 5 modelos con pesos (hsv, DINOv2, Mega-T, Mega-L, CLIP).
- La cache se migró de claves relativas a claves ruta + tamaño + mtime (una corrida tardó ~2 h); la migración se verificó con ese mismo chequeo.

## Límites
- 39 perros: cada perro pesa ~2,6 puntos; los IC son anchos (≈ ±0,08 en R@10).
- Cámaras fijas, una semana, un pueblo de Indonesia: el fondo repetido ayuda (97 % de los pares son de la misma cámara), el número es optimista para fotos de celular.
- Fotos ya recortadas y pequeñas; no mide el detector ni el recorte.
- No hay geo, fecha ni atributos: no se probó el score híbrido. Los subconjuntos (c) son al azar, no vecinos parecidos.
- Una sola consulta por pasada (la foto del medio) y un solo ajuste de preproceso por modelo.
- MegaDescriptor fue entrenado con datos de re-ID que pueden incluir Sibetan u otros sets con perros: no verificado.
- La latencia se midió con otros procesos de la máquina posibles (sesión interactiva); es orientativa. L-384 es ~20 veces más lenta que DINOv2.

## Desviaciones del plan
1. **Pesos de MegaDescriptor sin safetensors**: los repos solo publican `pytorch_model.bin`. timm los carga con `weights_only=True`, sin `trust_remote_code`. DINOv2 y CLIP sí usan safetensors.
2. **DINOv2 a 224 px** (receta del repo DINOv2) y no a los 518 px del config de timm, por CPU.
3. **MegaDescriptor-T-224**: cuadrado forzado (224, 224) en vez de `Resize(224)` de la ficha, por ser entrada fija.
4. El plan decía "submuestras de 50 y 100 distractores": se implementó como 50/100 negativos al azar por consulta (de Sibetan y YT-BB), 20 semillas.
5. El plan no fijaba el histograma ni la definición de noche: HSV 8×4×4 sobre 64×64 px; noche < 65. Ambos fijados antes de ver el Recall de los modelos.
6. "Micro" se definió por par (consulta, positivo).
7. La licencia de MegaDescriptor tiene campos contradictorios dentro del mismo repo (ver tabla); se asume la estricta.
8. Se añadieron después de ver resultados, a pedido del CTO/coordinador: la galería (d) y el bootstrap pareado (ver abajo). Son exploratorios.

## Cómo reproducir
```bash
cd services/vision
uv sync --locked --group bench          # torch CPU, timm, open_clip, pillow...
uv run --group bench python -m bench.run_benchmark \
  --sibetan ~/datasets/clarita-proxy/sibetan/Sibetan \
  --ytbb ~/datasets/clarita-proxy/ytbb/YT-BB-Dog/test \
  --out bench/results/preliminar-sibetan.json
```
Primera corrida: ~2 h de CPU (MegaDescriptor-L domina). Cache en `~/.cache/clarita-bench` (fuera del repo). El CI no instala el grupo `bench`: `uv sync --locked` solo trae numpy y las herramientas de dev.
