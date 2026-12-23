# ADR-0003 — Similitud visual: modelos preentrenados, no entrenamiento propio en MVP

- Estado: aceptado con spike · 2026-12-09
- Contexto: no hay dataset propio. La mayoría de los perros de Cochabamba son criollos marrones o negros de tamaño medio: un modelo genérico tiende a emparejar "perro marrón mediano" con cualquiera. Las fotos de calle son de noche, borrosas, lejanas o de perfil.
- Decisión:
  1. Detector (YOLO, clase `dog` de COCO): recorte + rechazo de fotos sin perro.
  2. Embedding preentrenado. M0 compara **DINOv2 ViT-S/14**, **MegaDescriptor** (re-ID animal) y **CLIP**, con y sin recorte.
  3. Ranking híbrido: coseno + distancia (PostGIS) + ventana temporal + atributos (tamaño, color, sexo, collar).
  4. Siempre top-k con humano decidiendo ("¿Es él?"). Nunca match automático.
  5. `model_version` en cada fila de embedding; cambiar de modelo = re-embeber todo (job de backfill).
  6. Inferencia **asíncrona**: publicar nunca espera a la visión.
  7. Servicio Python (FastAPI + ONNX Runtime CPU) en contenedor scale-to-zero. Hosting dentro de free tier (ADR-0007): Cloud Run como candidato principal, Modal como alternativa; se confirma tras el spike.
- Evaluación (gate M0): set propio de ~150–200 perros con ≥2 fotos de días o contextos distintos, con subconjunto de fotos de calle; galería con distractores de tamaño realista ya filtrada por geo/tiempo; Recall@1/5/10 y mAP. **Umbral propuesto: Recall@10 ≥ 0,6 en el subconjunto de calle.** Si no llega: se replantea (más atributos, búsqueda guiada por filtros, o fine-tune adelantado) antes de construir la UI de búsqueda.
- Post-MVP: fine-tune métrico (triplet/ArcFace) con pares confirmados por usuarios.
- Riesgo: Recall real desconocido hasta el spike. Ningún número de este ADR está verificado.

## Actualización 2026-12-10 — detector, licencias y primer benchmark
- **Detector:** D-FINE-S (Apache 2.0) en lugar de YOLO. Ultralytics YOLO es AGPL-3.0 y obligaría a publicar bajo esa licencia el servicio que lo use. Medición: [`../ml/detector.md`](../ml/detector.md).
- **"Sin perro" no bloquea (propuesta, por confirmar en M2):** si el detector no ve un animal, la app avisa "No vemos un perro en la foto. ¿La subes igual?" en vez de rechazarla. El detector cuenta como perro cualquiera de seis clases COCO (perro, gato, caballo, oveja, vaca, oso), porque en Tulum el modelo suele llamar caballo u oveja a un perro callejero; quien reporta ya dijo que es un perro. Con el umbral calibrado (D-FINE-S, 0,148), en Tulum se marca el 3 % de las fotos y pasa el 10 % de las fotos sin animales de COCO (15 de 150; IC 6-16 %). La elección del modo se hizo mirando Tulum, así que esas cifras son optimistas. El umbral definitivo sale de fotos de Cochabamba.
- **Embedding candidato:** DINOv2 ViT-S/14 (Apache 2.0, código y pesos). Mejor Recall@10 en Sibetan, 0,67 (0,60–0,76), pero 0,42 con cámara distinta y solo 7 perros. Informe: [`../ml/benchmark-preliminar.md`](../ml/benchmark-preliminar.md).
- **Fotos de celular (Tulum, 23 perros callejeros):** DINOv2 con recorte llega a Recall@10 0,48 (0,31–0,65) solo con la foto, por debajo de la meta de 0,6. Con distancia y tiempo, 0,67 (0,50–0,83).
- **Lugar y fecha pesan más de lo previsto:** sin mirar la foto aciertan 0,86 en el top 10, porque esos perros reaparecen a unos 23 m. Un perro perdido se mueve más, así que es un techo. Consecuencia para el producto: la lista de avisos cercanos y recientes es una función principal, no un plan B, y la foto sirve sobre todo para ordenarla (Recall@1 de 0,20 a 0,38). Los pesos del híbrido se calibran con datos de Cochabamba.
- **MegaDescriptor queda como referencia:** su ficha dice CC BY-NC 4.0 (no comercial) y rinde menos en esta prueba.
- El modelo definitivo se decide en el gate M0 (CLA-28), durante el piloto y con fotos de usuarios (ADR-0008).
