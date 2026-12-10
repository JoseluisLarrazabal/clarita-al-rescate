# Benchmark preliminar de embeddings (CLA-25, CLA-27)

- Fecha: 2026-12-10. Protocolo fijado antes de ver resultados: [`plan-benchmark-preliminar.md`](../plan-benchmark-preliminar.md). Datos: [`research/set-provisional.md`](../research/set-provisional.md).
- **Preliminar. No decide el gate M0** (ADR-0003): la fase 1 es de otro país, con cámaras fijas y 39 perros evaluables; la fase 2 (Tulum, al final) tiene 23.
- Código: `services/vision/app/eval_metrics.py` (métricas, solo numpy) y `services/vision/bench/run_benchmark.py`. Resultados: `services/vision/bench/results/preliminar-sibetan.json` (fase 1) y `preliminar-tulum.json` (fase 2, `bench/run_tulum.py`).

## Lectura en tres líneas
1. **Fase 1 (Sibetan, fotos ya recortadas):** DINOv2 pone al perro correcto en el top 10 el 67 % de las veces contra 23 % del histograma de color; con otra cámara (el caso real de la app) baja a 0,42 con solo 7 perros (IC 0,17–0,68). Ese 0,67 no es el rendimiento esperado en la app.
2. **Fase 2 (Tulum, fotos de celular, 23 perros):** recortar al perro apunta a mejorar (DINOv2 R@10 de 0,30 con foto completa a 0,48 con recorte; diferencia +0,18, IC 0,00 a 0,38, que roza el cero; con relleno cuadrado, que quita el sesgo del recorte central, la diferencia es +0,30, IC 0,12 a 0,49, pero ese ajuste se agregó después y Sibetan no lo confirma). El modelo mira al perro y no la calle: el fondo solo da 0,12, cerca del azar 0,07. Pero **la distancia y el tiempo solos, sin foto, dan R@10 0,86**, más que cualquier modelo y que el híbrido con los pesos fijados (0,67). La foto solo mejora R@1 (0,20 solos contra 0,38 con híbrido DINOv2). El híbrido de Tulum es un techo: casi todos los pares están a menos de 200 m. Estos números son los de la corrida corregida tras una revisión de código (ver "Correcciones tras revisión").
3. Todo es preliminar: 39 y 23 perros, un pueblo de Indonesia y una zona turística de México, IC anchos. No decide el gate M0.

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
- No hay geo, fecha ni atributos: el score híbrido se probó en la fase 2 (Tulum). Los subconjuntos (c) son al azar, no vecinos parecidos.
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

---

# Fase 2 — Tulum (CLA-27)

- Fecha: 2026-12-10. Reglas: [`plan-benchmark-preliminar.md`](../plan-benchmark-preliminar.md), secciones "Fase 2 — Tulum" y "Fase 2 — ajustes" (fijadas antes de calcular ningún Recall). Detector: [`detector.md`](detector.md). Código: `services/vision/bench/run_tulum.py`. Resultados (solo agregados): `services/vision/bench/results/preliminar-tulum.json`.
- **Preliminar y optimista.** 23 perros, fotos de celular en una zona turística de México, licencia CC BY-NC (solo para evaluar).
- **Los números de esta sección son los de la corrida corregida** (ver "Correcciones tras revisión": hora AM/PM, fotos sin perro, una coordenada inválida). La primera corrida, con los errores, está en esa sección con sus números.

## Montaje
- Solo fotos con `Total_Dogs` = 1 y con perro visible: 222 fotos (4 fotos sin perro excluidas a ojo y 2 con coordenada inválida). **Ítem** = un perro en un día, hasta 5 fotos repartidas por hora. 140 ítems de 109 perros forman la galería (todos los perros con foto de un solo perro, no solo los 23 con ≥ 2 días).
- **Consulta** = la primera foto (por hora) del día de cada ítem de los 23 perros con ≥ 2 días: 54 consultas, **82 pares** (consulta, positivo). Un solo positivo por par; el ítem de la consulta se excluye siempre de la galería. Promedio macro por perro; IC 95 % por bootstrap sobre perros (2.000, semilla 0). Empates pesimistas.
- **Azar teórico** (macro): R@1 0,007, R@5 0,036, R@10 **0,072**.
- Entradas por modelo: **foto completa**, **recorte** (D-FINE-S, modo animal, umbral 0,1478, caja principal de `app/crop.py`) y **solo fondo** (todas las cajas de animal con su margen del 10 % rellenas con el color medio de la foto), todas preregistradas. Añadidas tras revisión: **foto completa con relleno cuadrado** y **recorte con relleno cuadrado** (la imagen entera centrada en un cuadrado del color medio, antes del preproceso del modelo). La caché incluye la transformación (cajas y relleno) en la clave: ninguna entrada comparte embedding con otra.
- **Sin caja de animal: 6 de 222 fotos**; ahí el recorte y el fondo son la foto completa.
- Distancia: haversine. Ubicación del ítem = media de sus fotos; tiempo del ítem = media de sus horas (con AM/PM). La consulta usa su propia foto.
- **Híbrido** (pesos fijos, sin ajustar): `0,7·coseno + 0,2·exp(−d/2 km) + 0,1·exp(−|Δt|/14 días)`, con recorte y con foto completa. **Solo geo+tiempo**: los dos términos de distancia y tiempo, sin foto. **Atributos**: cuántos de color, sexo y tamaño coinciden exactamente (0 a 3).
- Los 6 pares a más de 200 m son de **2 perros**: el análisis exploratorio de >200 m **no se calculó** (el plan pedía ≥ 5 perros). Distancia mediana entre consulta y positivo: 23 m.

## Resultado principal (R@1 / R@5 / R@10; IC 95 % de R@10 entre paréntesis; 82 pares, 23 perros)
Azar: 0,007 / 0,036 / 0,072.

| Modelo | Foto completa | Recorte | **Solo fondo** | Híbrido con recorte | Híbrido con foto completa |
|---|---|---|---|---|---|
| Azar (embedding aleatorio) | 0,02/0,07/0,10 (0,00–0,23) | 0,02/0,07/0,10 (0,00–0,23) | 0,02/0,07/0,10 (0,00–0,23) | 0,16/0,21/0,28 (0,12–0,46) | 0,16/0,21/0,28 (0,12–0,46) |
| Histograma HSV | 0,04/0,12/0,19 (0,07–0,32) | 0,07/0,14/0,20 (0,07–0,35) | 0,00/0,09/0,12 (0,03–0,23) | 0,17/0,28/0,37 (0,20–0,55) | 0,07/0,26/0,33 (0,18–0,49) |
| **DINOv2 S/14** | 0,08/0,17/0,30 (0,16–0,45) | 0,24/0,36/0,48 (0,31–0,65) | 0,00/0,09/0,12 (0,03–0,23) | 0,38/0,58/0,67 (0,50–0,83) | 0,21/0,39/0,54 (0,39–0,68) |
| MegaDescriptor-T-224 | 0,00/0,05/0,11 (0,04–0,18) | 0,08/0,19/0,25 (0,12–0,39) | 0,01/0,07/0,11 (0,04–0,18) | 0,18/0,43/0,54 (0,38–0,70) | 0,06/0,10/0,24 (0,12–0,38) |
| MegaDescriptor-L-384 | 0,05/0,19/0,27 (0,14–0,42) | 0,16/0,21/0,30 (0,16–0,45) | 0,01/0,05/0,10 (0,02–0,21) | 0,23/0,56/0,70 (0,54–0,85) | 0,14/0,33/0,49 (0,32–0,64) |
| CLIP B/32 | 0,01/0,05/0,13 (0,04–0,24) | 0,08/0,15/0,25 (0,10–0,43) | 0,03/0,05/0,08 (0,01–0,15) | 0,28/0,50/0,63 (0,45–0,79) | 0,20/0,45/0,57 (0,39–0,74) |

El embedding aleatorio no mira la imagen: da lo mismo en las entradas visuales (por construcción) y su R@10 (0,10, IC 0,00–0,23) incluye el azar teórico (0,07).

**Con relleno cuadrado** (entradas añadidas tras ver los primeros resultados; no se usan para elegir nada):

| Modelo | Foto completa con relleno cuadrado | Recorte con relleno cuadrado |
|---|---|---|
| Histograma HSV | 0,04/0,12/0,17 (0,06–0,30) | 0,00/0,04/0,07 (0,00–0,17) |
| **DINOv2 S/14** | 0,20/0,27/0,33 (0,18–0,49) | 0,34/0,52/0,63 (0,46–0,80) |
| MegaDescriptor-T-224 | 0,03/0,05/0,14 (0,05–0,26) | 0,14/0,20/0,26 (0,13–0,41) |
| MegaDescriptor-L-384 | 0,07/0,18/0,24 (0,09–0,39) | 0,11/0,21/0,33 (0,17–0,51) |
| CLIP B/32 | 0,05/0,18/0,20 (0,09–0,35) | 0,09/0,17/0,26 (0,12–0,42) |

**Sin foto y techo de atributos** (mismos 82 pares):

| Puntaje | R@1 | R@5 | R@10 (IC 95 %) |
|---|---|---|---|
| **Solo distancia + tiempo (sin foto)** | 0,20 | 0,54 | **0,86 (0,73–0,96)** |
| Atributos (color, sexo, tamaño): **techo optimista, no es un resultado** | 0,59 | 0,89 | 0,93 (0,83–1,00) |

Los autores usaron esos atributos para decidir qué perro era cuál y los copiaron en cada foto: coinciden por construcción. Con empates pesimistas (muchos perros comparten atributos) esa fila ni siquiera es el techo teórico.

## Qué muestran el fondo solo y la geografía
- **Fondo solo:** con DINOv2, R@10 0,12 (IC 0,03–0,23), cerca del azar 0,07 y lejos del recorte 0,48. Con foto completa DINOv2 da 0,30: parte de ese número es el perro y no el lugar. Los otros modelos dan 0,08–0,12 con el fondo. **Ningún modelo reconoce perros por el fondo en este set**, así que el recorte no está ocultando un atajo de fondo, a diferencia de la fase 1. En fotos con el perro en primer plano el fondo queda casi todo gris (poca información), así que esta prueba es más débil ahí.
- **Geo+tiempo solo: R@10 0,86**, por encima de todo lo visual (máx. 0,63 con recorte y relleno cuadrado, 0,48 con el recorte preregistrado) y del híbrido con los pesos fijados (DINOv2 0,67). La mediana entre consulta y positivo es de 23 m: los perros callejeros se ven siempre en la misma zona y el set son pocos días. Con los pesos fijados (70 % foto) el híbrido **empeora** R@10 respecto a geo+tiempo solos (DINOv2 −0,18, IC −0,37 a −0,02; todos los modelos tienen la diferencia negativa con IC que excluye 0) y **mejora** R@1 (DINOv2 +0,18, IC 0,03 a 0,36). Lectura: la foto sirve para desempatar entre perros del mismo barrio, no para encontrarlos. Es un techo: un perro perdido se aleja más, y solo 2 perros tienen pares a más de 200 m.

## Diferencias pareadas (macro por perro; IC 95 %, mismos perros remuestreados)
| Comparación | Modelo | R@1 | R@10 |
|---|---|---|---|
| **Recorte − foto completa (preregistrado)** | DINOv2 | +0,16 (−0,02 a 0,36) | +0,18 (0,00 a 0,38) |
|  | Mega-T | +0,08 (0,01 a 0,18) | +0,14 (−0,02 a 0,31) |
|  | Mega-L | +0,11 (0,01 a 0,22) | +0,03 (−0,16 a 0,22) |
|  | CLIP | +0,07 (−0,01 a 0,17) | +0,13 (−0,04 a 0,32) |
|  | HSV | +0,03 (−0,09 a 0,16) | +0,01 (−0,12 a 0,17) |
| **Recorte con relleno cuadrado − foto completa con relleno cuadrado** | DINOv2 | +0,15 (−0,04 a 0,35) | +0,30 (0,12 a 0,49) |
|  | Mega-T | +0,11 (0,03 a 0,22) | +0,12 (−0,00 a 0,26) |
|  | Mega-L | +0,04 (0,01 a 0,08) | +0,09 (−0,12 a 0,30) |
|  | CLIP | +0,04 (−0,01 a 0,10) | +0,06 (−0,11 a 0,22) |
|  | HSV | −0,04 (−0,11 a 0,00) | −0,10 (−0,22 a −0,01) |
| **Híbrido con recorte − recorte solo** | DINOv2 | +0,14 (0,05 a 0,25) | +0,20 (0,07 a 0,33) |
|  | Mega-T | +0,10 (0,03 a 0,18) | +0,30 (0,16 a 0,45) |
|  | Mega-L | +0,07 (0,02 a 0,14) | +0,40 (0,25 a 0,55) |
|  | CLIP | +0,20 (0,08 a 0,36) | +0,38 (0,21 a 0,55) |
|  | HSV | +0,09 (0,01 a 0,20) | +0,17 (0,07 a 0,28) |
| **Recorte − solo fondo** | DINOv2 | +0,24 (0,10 a 0,41) | +0,36 (0,19 a 0,53) |
|  | Mega-T | +0,07 (−0,01 a 0,18) | +0,14 (−0,03 a 0,32) |
|  | Mega-L | +0,15 (0,04 a 0,28) | +0,20 (0,02 a 0,38) |
|  | CLIP | +0,05 (−0,04 a 0,16) | +0,18 (−0,00 a 0,38) |
|  | HSV | +0,07 (0,00 a 0,17) | +0,08 (−0,03 a 0,20) |
| **DINOv2 − otro, ambos con recorte** | HSV | +0,17 (0,03 a 0,33) | +0,28 (0,12 a 0,45) |
|  | Mega-T | +0,16 (0,01 a 0,33) | +0,23 (0,11 a 0,37) |
|  | Mega-L | +0,08 (−0,07 a 0,25) | +0,18 (0,04 a 0,33) |
|  | CLIP | +0,17 (0,03 a 0,33) | +0,22 (0,09 a 0,37) |

- **Qué parte de la ganancia del recorte sobrevive al relleno cuadrado.** DINOv2 (redimensiona a 256 y recorta 224 al centro) y CLIP (recorta al centro el lado largo) pierden los bordes; con la geometría de DINOv2, en 61 de las 216 fotos con caja menos de la mitad de la caja llega al modelo con la foto completa (medido sobre las 222 fotos de esta corrida). Con relleno cuadrado, DINOv2 sigue ganando con el recorte (R@10 +0,30 (0,12 a 0,49), más que sin relleno): la ganancia **no es solo un artefacto del recorte central**. En Mega-T y CLIP la diferencia R@10 baja o queda igual y su IC incluye 0; en Mega-L pasa de casi 0 a +0,09 con IC que incluye 0; en HSV el relleno cuadrado favorece a la foto completa (el color del relleno domina el histograma del recorte). Con 23 perros solo DINOv2 tiene un IC de R@10 que excluye 0 en ambas versiones.
- **El 0,63 con relleno cuadrado no se confirma en otro set.** Se repitió el mismo cambio en Sibetan con DINOv2 (cálculo aparte, no está en el código): R@10 pasa de 0,673 a 0,693 (diferencia +0,02, IC −0,03 a 0,06) y con cámara distinta baja de 0,42 a 0,32 (7 perros). Se vuelve a probar con las fotos de Cochabamba; hasta entonces vale el 0,48 preregistrado.
- Extras (no estaban en el plan, están en el JSON): híbrido con foto completa − híbrido con recorte, DINOv2 R@10 −0,13 (−0,34 a 0,07), R@1 −0,17 (−0,36 a 0,00); híbrido con recorte − geo+tiempo, descrito arriba.

## Qué sostienen los IC con 23 perros y qué no
- Cada perro pesa 4,3 puntos y los IC de R@10 miden ±0,15–0,17. Con esto se sostiene: DINOv2 con recorte supera al azar y al fondo solo, y el híbrido supera al recorte solo, con IC que excluyen 0; geo+tiempo solos superan a cualquier entrada visual en R@10 (el IC del híbrido contra geo+tiempo excluye 0); DINOv2 con recorte supera a Mega-T, CLIP e histograma en R@10 (contra Mega-L también en R@10, no en R@1).
- **No se sostiene:** que recortar mejore el R@10 en general (solo DINOv2 lo excluye del 0, y por muy poco sin relleno cuadrado: IC 0,004 a 0,38); un orden entre DINOv2 y Mega-L en R@1; ningún número absoluto como rendimiento de la app.
- Los IC solo reflejan qué perros salieron; no cubren que el set sea de una zona y unos días, ni que los 82 pares no sean independientes (un perro con varios días repite consultas). Se hicieron muchas comparaciones sin corregir: leer los IC que apenas excluyen 0 como indicios.

## Revisión a ojo (montaje en el scratchpad de la sesión)
- **DINOv2 con recorte, 4 aciertos y 4 fallos al azar** (consulta, positivo, mejor competidor de **otro perro**; en los aciertos el competidor queda por detrás del positivo): los aciertos son recortes de un perro entero con pose parecida; un acierto parte de una consulta pequeña y borrosa. En los fallos el competidor que gana es un perro de otro individuo con color o pose parecidos (otro perro de patrón blanco y negro echado, otro canela caminando), o la consulta y el positivo se ven muy distintos (positivo de espaldas y chico contra consulta de frente). Corrección: en la revisión anterior el "primero" incluía otras pasadas del mismo perro y por eso un fallo parecía "otra pasada del mismo perro"; ahora se excluyen y no ocurre.
- **Solo fondo, 4 fotos:** en las 4 el perro queda tapado por completo (perro caminando, primer plano de un perro negro, perro lejano, perro con la mano de quien fotografía en el cuadro). En el primer plano el fondo queda gris entero y en una foto con mano se tapa también la mano: el fondo conserva poco.

## Comprobaciones
- **Azar:** embedding aleatorio R@10 0,101 (IC 0,00–0,23) contra 0,072 teórico.
- **Consulta fuera de su ítem:** el ítem de la consulta se excluye en todos los puntajes (la consulta es la primera foto de ese ítem); los tipos de puntaje usan los mismos pares (comprobado con `assert`).
- **Hora:** tras corregir AM/PM, 0 de 291 horas del CSV difieren más de 5 minutos del nombre de archivo (antes 21).
- **Determinismo:** una segunda corrida completa dio un JSON idéntico, pero **usó la caché de embeddings y de detecciones**. Una tercera con caché vacía (detector y embeddings recalculados, incluidos los de relleno cuadrado) para aleatorio, HSV y DINOv2 también dio métricas idénticas. MegaDescriptor y CLIP no se recalcularon desde cero en esta versión.
- **Fase 1 sigue igual:** `embed_all` y `load_tulum` se tocaron (parámetros nuevos con el comportamiento anterior por defecto); se repitió la corrida completa de la fase 1 (con caché) y el JSON salió idéntico al publicado, salvo las latencias (verificado con el primer cambio de código; la corrección posterior solo tocó `run_tulum.py`).
- Tests sin torch: `tests/test_run_tulum.py` (armado de ítems, filtro de un perro, hora AM/PM, coordenadas inválidas, exclusión de fotos sin perro, consulta, haversine, híbrido con caso a mano, clave de caché por transformación).

## Límites
- 23 perros y 82 pares; fotos de celular de una sola zona y de pocos días; distancia mediana de 23 m entre consulta y positivo: el híbrido es un techo.
- La caja del detector no está verificada contra cajas dibujadas a mano (solo revisión a ojo); 6 fotos sin caja usan la foto completa.
- El modo animal del detector se eligió mirando Tulum (ver `detector.md`): el recorte aquí es optimista.
- La lista de fotos sin perro se hizo a ojo (4 fotos; hay 3 o 4 casos dudosos que se conservaron: perros lejanos, movidos o tapados). Una segunda revisión a ojo coincidió en las 4. De las dudosas que se conservaron, en `20210226_182154` tampoco distinguió un perro claro; se dejó para no cambiar la lista después de ver resultados.
- El relleno cuadrado para DINOv2 sigue recortando 6 % por lado del cuadrado (256 → 224) y se añadió después de ver resultados: no se usa para elegir el modelo.
- Fotos giradas sin marca EXIF se dejan como están; muchas muestran al perro lejos, movido o acostado.
- Los atributos son un techo por construcción, con empates pesimistas.
- Latencia y licencias de los embeddings: sin cambios (no se volvieron a medir). El pipeline con recorte suma el detector (D-FINE-S, 219 ms en CPU según `detector.md`) a la latencia de cada foto.

## Correcciones tras revisión (hechas después de ver la primera corrida; son correcciones de datos, no ajustes)
Una revisión de código encontró cinco problemas. Se corrigieron después de ver los primeros resultados; pesos, modelos, k y umbrales no cambiaron. La entrada "relleno cuadrado" es un añadido (la entrada original `full` y `crop` siguen siendo las preregistradas).
1. **Hora ignoraba AM/PM:** "5:40" con PM es 17:40. Con la hora mal, el tiempo entre fotos de un mismo día estaba mal. Corrección: PM suma 12 h si la hora < 12; "12:xx AM" es 0:xx; horas ≥ 13 se dejan. Contraste con el nombre de archivo (que trae la hora de captura): 21 horas del CSV diferían más de 5 minutos antes; **0 después**.
2. **Fotos sin perro visible:** se revisaron a ojo las 228 fotos de un solo perro con las cajas del detector dibujadas, sin mirar rangos. Se excluyeron 4 (`20210217_181149`, `20210217_182122`, `20210213_095934`, `20210215_184902`: manubrio y nota, manubrio y texto, camino vacío, patio movido). Se conservaron las dudosas (perro lejano, movido, tapado o girado). La lista está en el código (`NO_DOG_PHOTOS`).
3. **Coordenada inválida:** 4 filas del CSV (2 de un solo perro) traen latitud 87,47 (el valor del grado de longitud sin signo) en la zona de Tulum, que está a 20° N. No hay forma inequívoca de recuperar la latitud (las 4 filas del evento tienen el mismo valor erróneo), así que se **sacó de todos los rankings el ítem** (1 ítem, 2 fotos). Se validan las coordenadas contra un rectángulo de Tulum.
4. **Confusión recorte contra foto completa:** DINOv2 y CLIP recortan al centro; con la geometría de DINOv2, en 61 de las 216 fotos con caja (de las 222 de la corrida corregida) menos de la mitad de la caja llega al modelo con la foto completa (la revisión de código contó 63 de 228 en la primera corrida). Se añadieron `full_letterbox` y `crop_letterbox` (relleno cuadrado con el color medio) para los seis modelos, con claves de caché distintas. Resultado arriba.
5. **Montaje de revisión:** el "primero" incluía otras pasadas del perro de la consulta. Ahora se enmascaran. La frase que explicaba el rango 17 de la primera revisión era errónea y se corrigió.

Efecto en los números (DINOv2; R@1/R@5/R@10 con IC de R@10): 

| | Primera corrida | Corregida |
|---|---|---|
| DINOv2, Foto completa | 0,08/0,18/0,32 (0,17–0,49) | 0,08/0,17/0,30 (0,16–0,45) |
| DINOv2, Recorte | 0,27/0,37/0,49 (0,32–0,66) | 0,24/0,36/0,48 (0,31–0,65) |
| DINOv2, Solo fondo | 0,00/0,11/0,14 (0,05–0,24) | 0,00/0,09/0,12 (0,03–0,23) |
| DINOv2, Híbrido con recorte | 0,40/0,58/0,68 (0,51–0,83) | 0,38/0,58/0,67 (0,50–0,83) |
| DINOv2, Híbrido con foto completa | 0,22/0,42/0,56 (0,41–0,70) | 0,21/0,39/0,54 (0,39–0,68) |
| Solo distancia + tiempo | 0,16/0,56/0,86 (0,74–0,95) | 0,20/0,54/0,86 (0,73–0,96) |
| Atributos (techo) | 0,57/0,86/0,94 (0,84–1,00) | 0,59/0,89/0,93 (0,83–1,00) |

Perros con pares: 24 → 23; pares: 92 → 82; consultas: 57 → 54; fotos sin caja: 9 → 6.

Diferencias pareadas de R@10 (DINOv2, IC 95 %):

| | Primera corrida | Corregida |
|---|---|---|
| Recorte − foto completa | +0,16 (−0,00 a 0,35) | +0,18 (0,00 a 0,38) |
| Híbrido con recorte − recorte | +0,19 (0,08 a 0,31) | +0,20 (0,07 a 0,33) |
| Recorte − solo fondo | +0,35 (0,20 a 0,53) | +0,36 (0,19 a 0,53) |
| Híbrido con recorte − geo+tiempo | −0,19 (−0,36 a −0,03) | −0,18 (−0,37 a −0,02) |
| Híbrido con foto completa − híbrido con recorte | −0,12 (−0,31 a 0,08) | −0,13 (−0,34 a 0,07) |

Qué cambió y qué no: las conclusiones cualitativas se mantienen (fondo solo cerca del azar; geo+tiempo solo mejor que todo lo visual y que el híbrido en R@10; el híbrido mejora R@1). Los números cambian poco (≤ 0,03 en R@10 para el recorte). El IC de la ganancia del recorte sobre la foto completa pasó de rozar el 0 (−0,00 a 0,35) a excluirlo por poco (0,004 a 0,38): no lo leemos como evidencia firme, es el mismo resultado con otros pocos perros.

## Desviaciones y decisiones no fijadas en el plan
1. **Umbral 0,1478** (el valor calibrado, `detector.json`), no el 0,148 redondeado del plan.
2. El plan no definía qué fotos del ítem ni qué ubicación/tiempo usa cada lado: ítem = hasta 5 fotos repartidas por hora (igual que la fase 1); ubicación y hora del ítem = **media** de sus fotos; la consulta usa su propia foto. Fijado antes de correr.
3. **Geo+tiempo solos** = `0,2·exp(−d/2) + 0,1·exp(−|Δt|/14)` (los mismos pesos del híbrido, sin el coseno).
4. **Atributos** = número de coincidencias exactas (minúsculas, sin espacios, 0 a 3) con empates pesimistas; atributos del ítem = los de su primera foto.
5. Se calculó también el histograma HSV sobre foto completa y fondo (el plan pedía el del recorte): se informa la fila entera.
6. Extras exploratorios no pedidos: híbrido − geo+tiempo, híbrido con foto completa − híbrido con recorte, y las entradas con relleno cuadrado (añadidas tras ver resultados).
7. Sin caja de animal: recorte y fondo = foto completa (6 fotos).
8. El análisis de >200 m no se calculó (2 perros).
9. Cambios de código: `embed_all` acepta `keys`, `load` y `lat`; `load_tulum` guarda además la primera fila de cada foto.
10. Las correcciones de la sección anterior se hicieron después de ver la primera corrida.

## Reproducir
```bash
cd services/vision
uv sync --locked --group bench
uv run --group bench python -m bench.run_tulum \
  --tulum ~/datasets/clarita-proxy/tulum \
  --out bench/results/preliminar-tulum.json
```
Requiere la caché de detecciones o recalcula (D-FINE-S, ~1 min). Primera corrida de los 6 modelos con las 5 entradas: ~40 min de CPU (MegaDescriptor-L domina); con caché, segundos. `--montage <carpeta>` guarda las hojas de revisión (fuera del repo).
