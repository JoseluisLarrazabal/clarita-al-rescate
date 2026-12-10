# Detector de perro y recorte (CLA-26)

- Fecha: 2026-12-10. Reglas fijadas antes de medir: [`plan-benchmark-preliminar.md`](../plan-benchmark-preliminar.md), sección "Detector de perro". Datos: [`research/set-provisional.md`](../research/set-provisional.md).
- Código: `services/vision/app/crop.py` (regla de recorte, solo Python, con tests), `services/vision/bench/detect.py` (carga el detector y guarda las detecciones en cache) y `services/vision/bench/run_detector.py` (medición). Resultados: `services/vision/bench/results/detector.json`.
- **Preliminar.** Los positivos son fotos de Tulum (México), los negativos son de COCO. No hay cajas dibujadas a mano: no se puede medir si la caja elegida es la correcta, solo si el detector dice "hay perro".

## Resumen
1. **Causa principal de los puntajes bajos: confusión de clase.** D-FINE-S ve al perro callejero de Tulum, pero lo llama caballo, oveja o vaca (20210212_185206: caballo 0,95, perro 0,20; 20210216_095158: oveja 0,95, perro 0,18; 20210210_183923: caballo 0,94). Con solo la clase `dog` el umbral calibrado sale muy bajo (0,083 en D-FINE-S, 0,098 en RT-DETRv2) y deja pasar 1 de cada 3 fotos sin perro.
2. **Causa secundaria, menor:** de las 291 fotos de Tulum con fila en el CSV, unas pocas no muestran un perro que una persona pueda ver (manubrio, nota escrita, camino vacío). En la reserva son 3 o 4 de 135 fotos; eso explica una parte pequeña de los falsos rechazos, no el umbral bajo.
3. **Modo `animal`** (dog, cat, horse, sheep, cow, bear; la app acepta cualquier animal, porque quien reporta ya dijo que es un perro): el umbral sube a 0,148 (D-FINE-S) y 0,213 (RT-DETRv2) con los mismos falsos rechazos en calibración (7/156). **Sobre las 150 fotos sin animales, D-FINE-S acepta 15 (10,0 %) y RT-DETRv2 4 (2,7 %).** Los animales de COCO se aceptan casi todos (95-99 %): es lo esperado en este modo.
4. **Elección:** D-FINE-S, por la regla fijada (IC 95 % de Wilson solapados, 6,1-15,8 % contra 1,0-6,7 %, gana el más rápido: 219 ms contra 258 ms). El solape es por poco y la estimación puntual favorece a RT-DETRv2; con más fotos probablemente se separen. En la reserva, RT-DETRv2 en modo `animal` rechaza más perros reales (7/135 contra 4/135).
5. **Este cambio se eligió después de mirar Tulum:** sus números de Tulum en modo `animal` son optimistas. Falta confirmar con fotos de Cochabamba, y el umbral definitivo sale de ahí.

## Montaje
- **Positivos:** 291 fotos de Tulum con fila en el CSV (hay 376 archivos; 85 no tienen fila y se ignoran; hay filas de notas de voz y capturas sin archivo). 150 perros distintos, 228 fotos con `Total_Dogs` = 1. Se aplica la orientación EXIF; las fotos giradas sin marca EXIF se dejan como están.
- **Mitades:** calibración 156 fotos, reserva 135 fotos. Se separa por perro con semilla 0: dos perros que salen en una misma foto van al mismo lado, así que ningún perro queda en las dos mitades.
- **Negativos:** 300 fotos de COCO val2017 sin ninguna anotación `dog`, semilla 0: 150 con gato, caballo, oveja, vaca u oso ("confundibles") y 150 sin esos animales. Se bajan una a una a `~/datasets/clarita-proxy/coco-neg/` (fuera del repo).
- **Umbral:** el más alto con falsos rechazos ≤ 5 % en calibración (7 de 156 = 4,5 %), redondeado hacia abajo a 4 decimales. Un falso rechazo = foto sin ninguna caja `dog` válida con puntaje ≥ umbral.
- **Recorte:** entre las cajas sobre el umbral, solo compiten por tamaño las de puntaje ≥ 70 % del mejor; entre ellas gana la de mayor puntaje × raíz del área (así un manubrio grande de puntaje 0,24 no le gana a un perro chico de 0,73, ni un garabato de 0,55 a un perro de 0,91). 10 % de margen por lado, recortada a la foto. Con varios perros se devuelven todas las cajas. Sin ninguna: "sin perro".
- **Dos modos, misma regla de calibración, mitades y negativos:** `dog` (solo clase `dog`) y `animal` (dog, cat, horse, sheep, cow, bear). Un solo pase del detector sirve a los dos; la cache guarda la clase.
- **Negativos, tres grupos:** todos (300), 150 con animales que se confunden, 150 sin animales ("otros"). En modo `animal` los animales se aceptan por diseño, así que **cuenta el grupo de las 150 sin animales**.
- **Elección:** modo `dog`: menos falsos aceptados en los 300. Modo `animal`: menos falsos aceptados en las 150 sin animales. En ambos, "si empatan dentro del margen" no estaba definido; **lo definí como IC 95 % de Wilson solapados**, y entonces gana el más rápido en CPU.
- Cada detector se pide con puntaje ≥ 0,01 y se guarda en cache; los umbrales de trabajo son más altos.

## Resultados (reserva de Tulum, 135 fotos; 300 negativos)
| | `dog` D-FINE-S | `dog` RT-DETRv2 | `animal` D-FINE-S | `animal` RT-DETRv2 |
|---|---|---|---|---|
| Umbral calibrado | 0,0833 | 0,0976 | 0,1478 | 0,2132 |
| Falsos rechazos, calibración | 7/156 | 7/156 | 7/156 | 7/156 |
| Falsos rechazos, reserva | 5/135 = 3,7 % | 3/135 = 2,2 % | 4/135 = 3,0 % | 7/135 = 5,2 % |
| Falsos rechazos, reserva, `Total_Dogs` = 1 | 3/108 = 2,8 % | 3/108 = 2,8 % | 3/108 = 2,8 % | 6/108 = 5,6 % |
| Falsos aceptados, 300 negativos | 96 = 32,0 % (IC 27,0-37,5) | 83 = 27,7 % (22,9-33,0) | 163 = 54,3 % | 149 = 49,7 % |
| Falsos aceptados, 150 con animales | 76 = 50,7 % | 69 = 46,0 % | 148 = 98,7 % | 145 = 96,7 % |
| **Falsos aceptados, 150 sin animales** | 20 = 13,3 % (8,8-19,7) | 14 = 9,3 % (5,6-15,1) | **15 = 10,0 % (6,1-15,8)** | **4 = 2,7 % (1,0-6,7)** |
| Latencia CPU, mediana, lote 1, 8 hilos | 219 ms | 258 ms | igual | igual |
| Fotos de un perro con más de 1 caja distinta sobre el umbral (las 228; cajas con IoU >= 0,7 cuentan como una) | 111 (49 %) | 105 (46 %) | 91 (40 %) | 62 (27 %) |

Los IC son de Wilson al 95 %, contando fotos como si fueran independientes: varias fotos del mismo perro hacen que sean algo más anchos en la realidad. Los IC de falsos rechazos en la reserva van de 1,6 a 8,4 % (D-FINE `dog`) y de 2,5 a 10,3 % (RT-DETRv2 `animal`); las diferencias entre detectores ahí no son concluyentes. La latencia de una corrida anterior fue 202 ms y 263 ms: varía unos 10 % entre corridas.

**Elección por la regla:** modo `animal`, 150 sin animales: IC 6,1-15,8 % y 1,0-6,7 % se solapan, gana **D-FINE-S** (más rápido). Modo `dog`, 300 negativos: IC solapados, también D-FINE-S.

**Falsos rechazos por tamaño relativo de la caja** (reserva, un perro; el tamaño es el de la caja de mayor puntaje del propio detector, sin umbral): D-FINE-S `animal`, menos de 2 % del área 1/45; 2-10 % 1/36; 10 % o más 1/27. Con 1 rechazo por casilla no se puede concluir nada.

**Solo informativo** (no se eligió nada con esto; el umbral de la regla es el de arriba). Falsos rechazos en la reserva / falsos aceptados en los 300 / en los 150 sin animales:
| Umbral | Detector | Modo | FR reserva | FA 300 | FA sin animales |
|---|---|---|---|---|---|
| 0,3 | D-FINE-S | `dog` | 18/135 = 13,3 % | 15 = 5,0 % | 1 = 0,7 % |
| 0,3 | D-FINE-S | `animal` | 6/135 = 4,4 % | 148 = 49,3 % | 4 = 2,7 % |
| 0,3 | RT-DETRv2 | `dog` | 14/135 = 10,4 % | 18 = 6,0 % | 3 = 2,0 % |
| 0,3 | RT-DETRv2 | `animal` | 8/135 = 5,9 % | 146 = 48,7 % | 3 = 2,0 % |
| 0,5 | D-FINE-S | `dog` | 38/135 = 28,1 % | 6 = 2,0 % | 0 |
| 0,5 | D-FINE-S | `animal` | 14/135 = 10,4 % | 142 = 47,3 % | 0 |
| 0,5 | RT-DETRv2 | `dog` | 29/135 = 21,5 % | 8 = 2,7 % | 0 |
| 0,5 | RT-DETRv2 | `animal` | 14/135 = 10,4 % | 142 = 47,3 % | 0 |

Con umbral 0,3 en modo `animal`, D-FINE-S rechaza 4,4 % de los perros de la reserva y deja pasar 2,7 % de las fotos sin animales: es más cómodo que el umbral de la regla, pero se descubrió mirando la reserva, no se usó para elegir.

## Revisión a ojo (D-FINE-S, modo `animal`, umbral 0,148)
- **24 recortes al azar de la reserva:** los 24 son un perro o un animal que parece perro (uno oscuro y borroso, 186, y uno parcialmente tapado por un auto, 247, con puntaje bajo, son perros plausibles). Perros dormidos, de espaldas y a contraluz también salen bien.
- **Los 4 falsos rechazos de la reserva:** una nota escrita sobre un camino, un manubrio con texto, un camino vacío girado, y una mancha diminuta en un paisaje que podría ser un perro lejano (no se puede afirmar). Los tres primeros no tienen perro visible: el supuesto del plan de que todas las fotos con fila muestran un perro no se cumple.
- **12 falsos aceptados de las 150 sin animales, al azar** (de 15): personas, muñecos de peluche, objetos pequeños (un cuadro, una caja, una sombrilla, un bulto en la playa), una pila de bolsas. Ninguno es un perro; algunos son cajas diminutas.
- **Las seis fotos antes problemáticas:** 5 de 6 reciben una caja sobre el perro visible (20210218_100545, 20210212_185206, 20210216_095158, 20210217_181713, 20210210_183923). En 20210212_185206 y 20210210_183923 el animal sale borroso por movimiento y la caja elegida es suelta (ancha); contiene al perro. En 20210214_180458 la caja elegida (puntaje 0,73) es una figura chica al borde izquierdo del camino; no puedo confirmar a ojo que sea un perro, y el manubrio grande de puntaje 0,24 ya no gana. En 20210217_181713 la caja elegida (0,91) es el perro; el garabato (0,55) no compite.
- **Fotos de un perro con varias cajas:** 40 % (91 de 228): el umbral bajo deja cajas extra sobre otros objetos. Antes se contaba 75 %, pero eran en su mayoría el mismo perro repetido (una caja por clase y cajas casi idénticas); ahora se descartan las cajas con IoU >= 0,7 con otra ya conservada. La caja elegida fue la correcta en la revisión de los recortes, pero no hay forma automática de comprobarlo.

## Licencias (leídas de cada ficha HF, 2026-12-10)
| Detector | Repo y commit | Licencia (ficha) |
|---|---|---|
| D-FINE-S, entrenado solo en COCO | `ustc-community/dfine-small-coco` @ `f79e65b5fbb33ceb9d3ebba042955d7410c608f8` | `license: apache-2.0` |
| RT-DETRv2-R18 | `PekingU/rtdetr_v2_r18vd` @ `5650961749fa93567c0d46fc7f43ea4f9e914107` | `license: apache-2.0` |

Pesos en `safetensors`, sin `trust_remote_code`. Ultralytics YOLO queda fuera (AGPL-3.0). Tulum es CC BY-NC 4.0: se usa solo para evaluar, atribución en [`research/set-provisional.md`](../research/set-provisional.md). COCO: las fotos son de Flickr con licencias variadas; se usan para evaluar y no se guardan en el repo.

## Límites
- **El modo `animal` se eligió después de mirar Tulum** (el plan lo registra). Sus números de Tulum son optimistas; se confirma con fotos de Cochabamba.
- En modo `animal` se acepta casi cualquier animal (95-99 % de los de COCO). Es por diseño: la app avisa y pregunta, no rechaza.
- Los positivos incluyen unas pocas fotos sin perro visible; empujan el umbral un poco hacia abajo. Quitarlas cambiaría el umbral; no se hizo porque no es la regla fijada.
- Sin cajas de verdad: no se mide si la caja elegida es correcta, ni cuántos perros hay por foto.
- Las fichas dicen que ambos modelos se entrenaron en COCO train2017 y se validaron en val2017: los negativos los ven "limpios" y los falsos aceptados pueden salir optimistas.
- Tulum son fotos de celular en una ciudad turística de México; Cochabamba puede dar otros números.
- Latencia: una foto de 4032×1960, 8 hilos, CPU de desarrollo, sin cuantizar. No es la del servidor final.
- Un solo corte 50/50 con semilla 0; no se repitió con otras semillas. Elegir entre detectores con 150 negativos "otros" es poco concluyente (IC solapados).

## Reproducir
```
cd services/vision
uv sync --locked --group bench
# anotaciones de COCO: bajar annotations_trainval2017.zip, extraer solo instances_val2017.json a
# ~/datasets/clarita-proxy/coco-neg/annotations/ y borrar el zip
uv run --group bench python -m bench.run_detector \
    --tulum ~/datasets/clarita-proxy/tulum --coco ~/datasets/clarita-proxy/coco-neg \
    --out bench/results/detector.json
```
Las 300 fotos de COCO se bajan solas (desde el espejo S3 de COCO, a un archivo temporal y luego renombrado). La cache de detecciones queda en `~/.cache/clarita-bench/` y se invalida si cambian la foto, los pesos o el preproceso. Los IDs de las fotos salen de la semilla 0. `--montage <carpeta>` guarda las hojas de revisión (fuera del repo).
