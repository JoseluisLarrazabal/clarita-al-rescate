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
