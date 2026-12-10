"""Elección del recorte de perro (CLA-26). Lógica pura, sin torch.

Regla (docs/plan-benchmark-preliminar.md, "Detector de perro"): entre las cajas `dog` con puntaje
>= umbral solo compiten las de puntaje >= 70 % del mejor, y entre ellas gana la de mayor
puntaje x raiz(area) (evita elegir un manubrio grande antes que el perro chico); la caja se
agranda un 10 % por lado y se recorta a la imagen. Con varios perros se devuelven todas las
cajas, sin repetir el mismo animal: se descarta toda caja con IoU >= 0,7 con otra ya conservada
(el detector emite una caja por clase y cajas casi idénticas). Sin ninguna: None ("sin perro").
"""

import math
from dataclasses import dataclass

Box = tuple[float, float, float, float]  # x0, y0, x1, y1 en pixeles
MARGIN = 0.10
COMPETE = 0.70  # fracción del mejor puntaje para competir por tamaño
DUP_IOU = 0.70  # IoU desde el cual dos cajas son el mismo animal


@dataclass(frozen=True)
class DogCrops:
    main: Box  # caja elegida, con margen, dentro de la imagen
    main_score: float
    boxes: list[Box]  # todas las cajas sobre el umbral (sin margen), la elegida primero


def clamp_box(box: Box, size: tuple[int, int]) -> Box | None:
    """Recorta la caja a la imagen (ancho, alto); None si es degenerada, no finita o queda vacía."""
    if not all(math.isfinite(v) for v in box):
        return None
    w, h = size
    x0, y0, x1, y1 = (
        max(0.0, box[0]),
        max(0.0, box[1]),
        min(float(w), box[2]),
        min(float(h), box[3]),
    )
    return (x0, y0, x1, y1) if x1 > x0 and y1 > y0 else None


def expand_box(box: Box, size: tuple[int, int], margin: float = MARGIN) -> Box:
    """Agranda `margin` x ancho/alto por cada lado y recorta a la imagen."""
    x0, y0, x1, y1 = box
    dx, dy = (x1 - x0) * margin, (y1 - y0) * margin
    out = clamp_box((x0 - dx, y0 - dy, x1 + dx, y1 + dy), size)
    assert out is not None  # una caja válida agrandada sigue siendo válida
    return out


def iou(a: Box, b: Box) -> float:
    iw = min(a[2], b[2]) - max(a[0], b[0])
    ih = min(a[3], b[3]) - max(a[1], b[1])
    inter = max(0.0, iw) * max(0.0, ih)
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / union


def choose_dog(
    detections: list[tuple[Box, float]], threshold: float, size: tuple[int, int]
) -> DogCrops | None:
    """Caja principal y cajas `dog` sin duplicados (IoU >= 0,7); None ("sin perro") sin ninguna."""
    kept = []
    for box, score in detections:
        b = clamp_box(box, size)
        if b is not None and score >= threshold:
            kept.append((score * math.sqrt((b[2] - b[0]) * (b[3] - b[1])), score, b))
    if not kept:
        return None
    best = max(t[1] for t in kept)
    # competidoras primero; sort estable: empate = el primero que llegó
    kept.sort(key=lambda t: (t[1] >= COMPETE * best, t[0]), reverse=True)
    boxes: list[Box] = []
    for k in kept:
        if all(iou(k[2], b) < DUP_IOU for b in boxes):
            boxes.append(k[2])
    return DogCrops(main=expand_box(kept[0][2], size), main_score=kept[0][1], boxes=boxes)
