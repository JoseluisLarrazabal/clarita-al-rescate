# Plan — Protocolo de evaluación y benchmark preliminar (CLA-25, CLA-27)

- Aprobado por el CTO el 2026-12-10. Datos: [`research/set-provisional.md`](research/set-provisional.md).
- Objetivo: protocolo reproducible y primer número de Recall con criollos sueltos. **Preliminar: no decide el gate M0.**

## Protocolo (fijado antes de ver resultados)
- **Ítem de galería** = una pasada de Sibetan (equivale a un aviso), con hasta 5 fotos repartidas de forma pareja. **Consulta** = una foto, la del medio de otra pasada.
- **Puntaje** = máximo coseno entre la consulta y las fotos del ítem.
- **Métrica principal:** Recall@10 con **un solo positivo**. Por cada par (pasada consulta, pasada positiva) del mismo perro se quitan de la galería las demás pasadas de ese perro. Imita un aviso único del dueño.
- **Promedio por perro** (macro): un perro con 17 pasadas no debe dominar. IC 95 % por bootstrap sobre perros.
- Secundarias: Recall@1 y @5, mAP con todos los positivos, y la versión por consulta (micro).
- **Galerías:** (a) solo Sibetan, la principal; (b) más YT-BB-Dog test como distractores; (c) submuestras de 50 y 100 distractores, que simulan el filtro por zona y fecha porque el set no trae geo.
- **Subconjuntos:** día/noche de consulta contra positivo, y misma cámara contra distinta si el nombre del archivo lo permite (mide cuánto ayuda el fondo).
- **Referencias:** azar e histograma de color. Un modelo que no supere al histograma no sirve.

## Modelos
DINOv2 ViT-S/14, MegaDescriptor (T-224 y L-384) y CLIP ViT-B/32. Se registran licencia, dimensión y latencia en CPU por foto.

## No se puede medir con este set
Con y sin recorte (ya viene recortado), score híbrido (sin atributos ni geo), fotos de celular.

## Verificación
Tests de las métricas con casos calculados a mano · azar cerca del valor teórico · dos corridas dan lo mismo · CI verde sin instalar torch.

## Fase 2 — Tulum: recorte y score híbrido (fijado antes de ver resultados, 2026-12-10)
Datos: 376 fotos completas de celular, 150 perros callejeros, CSV con `Dog_ID_No`, fecha, hora, GPS, sexo, color y tamaño. 41 perros aparecen en ≥ 2 días; 24 contando solo fotos con un único perro.

- **Ítem de galería** = un perro en un día (equivale a un aviso), hasta 5 fotos. **Consulta** = la primera foto del mismo perro en otro día. Un solo positivo, promedio por perro, IC 95 % por bootstrap, igual que en la fase 1.
- **Análisis principal:** solo fotos con un perro (`Total_Dogs` = 1). Con varios perros en la foto no se sabe qué recorte es cuál.
- **Con y sin recorte:** foto completa contra recorte del detector. Si el detector no encuentra perro se usa la foto completa y se informa cuántas veces pasó.
- **Score híbrido sin ajustar pesos con estos datos:** `0,7·coseno + 0,2·exp(-d/2 km) + 0,1·exp(-Δt/14 días)`. Con 24 perros, buscar los mejores pesos sería sobreajuste. Se muestra además el resultado **solo con distancia y tiempo**, sin foto: si ese solo ya acierta, el mérito no es del modelo.
- **Atributos: solo como techo optimista, en fila aparte.** Los autores usaron color, sexo y tamaño para decidir qué perro era cuál, y copiaron los datos en cada foto. Coinciden por construcción; contarlos en el resultado principal sería trampa.
- **Trampa de la distancia:** solo 1 de 150 perros aparece en más de una zona de muestreo, y un perro perdido se mueve más. El híbrido de Tulum es un techo, no una predicción.
- **Multi-pose (MPDD)** ya viene recortado y es casi todo de raza en una misma sesión: se usa como distractor, no como métrica.
- **Detalles del archivo de Tulum (vistos al revisar las fotos, sin correr modelos):** las etiquetas `X(0)` del CSV corresponden al archivo `X_0_.jpg`; hay fotos sin fila en el CSV, que se ignoran; hay fotos giradas sin marca EXIF, que se dejan como están porque a la app también van a llegar así. Muchas muestran al perro lejos, movido o acostado.

## Detector de perro (CLA-26), reglas fijadas antes de medir (2026-12-10)
- **Licencia primero:** Ultralytics YOLO es AGPL-3.0 y obligaría a publicar bajo esa licencia el servicio que lo use. Se descarta. Candidatos con Apache 2.0 y clase `dog` de COCO: **D-FINE-S** y **RT-DETRv2 (R18)**, los dos por Hugging Face `transformers`.
- **Positivos:** todas las fotos de Tulum con fila en el CSV (todas muestran al menos un perro). **Negativos:** 300 fotos de COCO val2017 sin perro, 150 de ellas con animales que se confunden (gato, caballo, oveja, vaca, oso), semilla fija.
- **Umbral:** el más alto que deja los falsos rechazos en ≤ 5 % sobre la mitad de calibración de Tulum, separada por perro; se informa el resultado en la otra mitad. Preferimos dejar pasar una foto dudosa antes que rechazar a un perro real: la persona que avisa está en la calle y no va a repetir la foto.
- **Elección:** menos falsos aceptados con ese umbral; si empatan dentro del margen, el más rápido en CPU.
- **Recorte:** la caja `dog` con mayor puntaje × raíz del área, con 10 % de margen. Con varios perros se devuelven todas las cajas.
- Límite conocido: COCO val puede haber influido en cómo se entrenaron los modelos; los falsos aceptados pueden salir optimistas.
- **Cambios tras medir el detector (2026-12-10). Se decidieron después de ver sus resultados, pero antes de calcular ningún Recall en Tulum:**
  1. El supuesto "todas las fotos con fila muestran un perro" es falso: hay fotos de manubrio, de camino vacío y con notas escritas.
  2. Causa principal de los puntajes bajos: el modelo ve al perro callejero, pero lo llama caballo, oveja o vaca (comprobado en 12 fotos con un perro evidente). Cambio: el puntaje de animal es el máximo entre `dog`, `cat`, `horse`, `sheep`, `cow` y `bear`. Quien reporta ya dijo que es un perro, así que confundirlo con otra especie importa menos que no verlo.
  3. La regla del recorte elegía a veces una caja grande y dudosa (un manubrio) antes que el perro. Cambio: solo compiten por tamaño las cajas con puntaje ≥ 70 % del mejor.
  4. Se informan las dos versiones, `solo dog` y `animal`. Como el cambio se eligió mirando Tulum, sus números en Tulum son optimistas; se confirma con fotos de Cochabamba.

## Fase 2 — ajustes fijados antes de calcular ningún Recall en Tulum (2026-12-10)
- **Control "solo fondo":** se tapan todas las cajas de animal (con su margen) con el color medio de la foto y se calcula el embedding. Si el fondo solo acierta casi igual que la foto completa, la foto completa reconoce el lugar y no al perro.
- **Cuatro entradas visuales por modelo:** foto completa, recorte, solo fondo, y histograma de color del recorte como piso.
- **Sin foto:** solo distancia y tiempo.
- **Híbrido:** recorte + distancia + tiempo, con los pesos ya fijados. Se informa también foto completa + distancia + tiempo.
- **Comparación principal para CLA-27:** recorte contra foto completa, y recorte contra híbrido, en Recall@10, con diferencia pareada por perro e IC 95 %.
- **Detector:** D-FINE-S en modo animal, umbral 0,148, caja principal de `app/crop.py`. Sin caja: foto completa, contando cuántas.
- **Segundo análisis (exploratorio):** pares con más de 200 m entre consulta y positivo, si hay al menos 5 perros.

## Correcciones tras revisión (2026-12-10; hechas DESPUÉS de ver los primeros resultados de la fase 2)
Una revisión de código encontró cinco problemas de datos. No se tocaron pesos, modelos, k ni umbrales. Detalle y números antes/después en [`ml/benchmark-preliminar.md`](ml/benchmark-preliminar.md).
1. La hora del CSV ignoraba la columna AM/PM ("5:40" PM es 17:40). Corregido y contrastado con la hora del nombre de archivo (21 discrepancias de más de 5 minutos antes, 0 después).
2. Fotos de un perro sin perro visible: lista explícita de exclusión (4 fotos: manubrio con nota, manubrio con texto, camino vacío, patio movido), revisada a ojo sobre todas las fotos con las cajas dibujadas y sin mirar rangos.
3. Una coordenada inválida (latitud 87,47 en una zona a 20° N) sin forma inequívoca de corregirla: se saca el ítem de todos los rankings (1 ítem, 2 fotos); las coordenadas se validan contra un rectángulo de Tulum.
4. Confusión entre recorte y foto completa por el recorte central del preproceso: se añaden `full_letterbox` y `crop_letterbox` (relleno cuadrado con el color medio). `full` y `crop` siguen siendo las entradas preregistradas; se informan ambas diferencias.
5. El montaje de revisión incluía otras pasadas del mismo perro entre los candidatos: ahora se enmascaran.
