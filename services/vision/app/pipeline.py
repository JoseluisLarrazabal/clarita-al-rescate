"""Pipeline de visión v1 (CLA-29): D-FINE-S + DINOv2 ViT-S/14 en ONNX Runtime CPU, sin torch.

Reproduce en numpy + Pillow lo medido en el benchmark: bench/detect.py (modo `animal`),
app/crop.py y el preproceso `dinov2-s14` de bench/run_benchmark.py sobre el recorte principal.
La paridad contra torch se comprueba con bench/parity_onnx.py.
"""

import math
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image

from app.crop import DogCrops, choose_dog

DETECTOR_REPO = "ustc-community/dfine-small-coco"
DETECTOR_COMMIT = "f79e65b5fbb33ceb9d3ebba042955d7410c608f8"
EMBEDDER_REPO = "timm/vit_small_patch14_dinov2.lvd142m"
EMBEDDER_COMMIT = "4610ca143709d58a633b6397a74412c2c3842454"
# El commit va en el nombre: un .onnx exportado de otro commit no se carga.
DETECTOR_FILE = f"dfine-s-{DETECTOR_COMMIT[:8]}.onnx"
EMBEDDER_FILE = f"dinov2-s14-{EMBEDDER_COMMIT[:8]}.onnx"
# `crop10-v2` = todo lo que entra al modelo (decodificado, preproceso y recorte): subirlo si cambia.
MODEL_VERSION = f"dinov2-s14@{EMBEDDER_COMMIT[:8]}+dfine-s@{DETECTOR_COMMIT[:8]}+crop10-v2"

THRESHOLD = 0.1478  # docs/ml/detector.md, modo `animal`
ANIMAL_IDS = (15, 16, 17, 18, 19, 21)  # COCO: cat, dog, horse, sheep, cow, bear
MEAN = np.array((0.485, 0.456, 0.406), dtype=np.float32)
STD = np.array((0.229, 0.224, 0.225), dtype=np.float32)
MAX_ASPECT = 10


def _resample_axis(a: np.ndarray, out: int, axis: int) -> np.ndarray:
    """Un paso del bilinear con antialias de torchvision sobre uint8 (punto fijo con pesos int16).

    No es el de Pillow: difiere en 1 nivel en algunos píxeles, y eso mueve la caja del detector
    lo bastante para cambiar el recorte.
    """
    size = a.shape[axis]
    scale = size / out
    support = max(scale, 1.0)
    center = (np.arange(out) + 0.5) * scale
    first = np.maximum((center - support + 0.5).astype(np.int64), 0)
    end = np.minimum((center + support + 0.5).astype(np.int64), size)
    taps = first[:, None] + np.arange(int((end - first).max()))
    weights = np.maximum(0.0, 1.0 - np.abs((taps - center[:, None] + 0.5) / support))
    weights *= taps < end[:, None]
    weights /= weights.sum(axis=1, keepdims=True)
    bits = 0  # la mayor precisión con la que el peso máximo cabe en int16
    while bits < 22 and int(0.5 + weights.max() * (1 << (bits + 1))) < 1 << 15:
        bits += 1
    fixed = (0.5 + weights * (1 << bits)).astype(np.int32)
    shape = [1] * a.ndim
    shape[axis] = out
    acc = 1 << (bits - 1)
    for k in range(taps.shape[1]):
        pixels = a.take(np.minimum(taps[:, k], size - 1), axis=axis)
        acc = acc + pixels * fixed[:, k].reshape(shape)
    return np.clip(acc >> bits, 0, 255).astype(np.uint8)


def detector_input(img: Image.Image) -> np.ndarray:
    """640x640 sin conservar proporción y 0..1, como el procesador de D-FINE (torchvision)."""
    a = np.asarray(img)
    # Primero el ancho, por bandas de 64 filas: mismo resultado y 3x más rápido (caché).
    bands = [_resample_axis(a[i : i + 64], 640, axis=1) for i in range(0, len(a), 64)]
    a = _resample_axis(np.concatenate(bands), 640, axis=0)
    return (a.astype(np.float32) / 255).transpose(2, 0, 1)[None]


def embedder_input(crop: Image.Image) -> np.ndarray:
    """Resize(256, bicúbico) + CenterCrop(224) + normalización ImageNet, como torchvision."""
    w, h = crop.size
    # Una tira de 1 px llevada a 256 de lado corto ocuparía GB; solo se usa su centro.
    if max(w, h) > MAX_ASPECT * min(w, h):
        nw, nh = min(w, MAX_ASPECT * h), min(h, MAX_ASPECT * w)
        crop = crop.crop(((w - nw) // 2, (h - nh) // 2, (w + nw) // 2, (h + nh) // 2))
        w, h = crop.size
    size = (256, int(256 * h / w)) if w <= h else (int(256 * w / h), 256)
    left, top = round((size[0] - 224) / 2), round((size[1] - 224) / 2)
    img = crop.resize(size, Image.Resampling.BICUBIC).crop((left, top, left + 224, top + 224))
    return ((np.asarray(img, dtype=np.float32) / 255 - MEAN) / STD).transpose(2, 0, 1)[None]


def _cpu_quota() -> int:
    """Hilos según la cuota del contenedor (cgroup v2); 0 = que decida ONNX Runtime.

    ONNX Runtime cuenta los núcleos del host e ignora la cuota (`docker --cpus`).
    """
    try:
        quota, period = Path("/sys/fs/cgroup/cpu.max").read_text().split()
        return max(1, math.ceil(int(quota) / int(period)))
    except (OSError, ValueError):  # sin cgroup v2, o cuota "max"
        return 0


class Pipeline:
    def __init__(self, detector, embedder):
        self.detector, self.embedder = detector, embedder

    @classmethod
    def load(cls, models_dir: Path) -> "Pipeline":
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = _cpu_quota()
        return cls(
            *(
                ort.InferenceSession(models_dir / f, opts, providers=["CPUExecutionProvider"])
                for f in (DETECTOR_FILE, EMBEDDER_FILE)
            )
        )

    def detect(self, img: Image.Image) -> DogCrops | None:
        logits, boxes = self.detector.run(None, {"pixel_values": detector_input(img)})
        # Igual que post_process_object_detection de transformers: top-k sobre consulta x clase.
        scores = (1 / (1 + np.exp(-logits[0]))).ravel()
        top = np.argsort(-scores, kind="stable")[: logits.shape[1]]
        query, label = np.divmod(top, logits.shape[2])
        cx, cy, bw, bh = boxes[0][query].T
        w, h = img.size
        xyxy = np.stack([cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2], axis=1)
        xyxy = xyxy * np.array((w, h, w, h), dtype=np.float32)
        animal = np.isin(label, ANIMAL_IDS)
        pairs = zip(xyxy[animal].tolist(), scores[top][animal].tolist(), strict=True)
        dets = [(tuple(b), s) for b, s in pairs]
        return choose_dog(dets, THRESHOLD, img.size)

    def __call__(self, img: Image.Image) -> dict:
        """`img`: RGB ya girada según EXIF."""
        w, h = img.size
        found = self.detect(img)
        bbox = score = None
        crop = img  # sin animal se usa la foto completa, como en el benchmark: avisar, no bloquear
        if found:
            x0, y0, x1, y1 = found.main
            crop = img.crop((math.floor(x0), math.floor(y0), math.ceil(x1), math.ceil(y1)))
            bbox, score = [x0 / w, y0 / h, x1 / w, y1 / h], found.main_score
        emb = self.embedder.run(None, {"pixel_values": embedder_input(crop)})[0][0]
        emb = emb / max(float(np.linalg.norm(emb)), 1e-12)
        return {
            "bbox": bbox,
            "score": score,
            "embedding": emb.tolist(),
            "model_version": MODEL_VERSION,
            "width": w,
            "height": h,
        }
