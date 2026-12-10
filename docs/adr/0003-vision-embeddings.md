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
