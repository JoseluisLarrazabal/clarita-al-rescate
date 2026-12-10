"""Detectores de perro para CLA-26 (D-FINE-S y RT-DETRv2-R18, ambos Apache-2.0, COCO).

`detect_all` devuelve las cajas de las seis clases de ANIMALS (con su clase) con puntaje
>= SCORE_FLOOR, en pixeles de la foto ya girada según EXIF; `only` filtra por clase.
La cache vive fuera del repo; su clave sigue la de los
embeddings (ruta + tamaño + mtime) y la identidad incluye modelo, commit de los pesos, preproceso
y clases.
"""

import os
import statistics
import time
from pathlib import Path

import numpy as np

from bench.run_benchmark import file_sig

SCORE_FLOOR = 0.01  # piso de la cache; los umbrales de trabajo son más altos
DOG = "dog"
# Los detectores COCO suelen llamar caballo/oveja/vaca a un perro callejero: modo "animal".
ANIMALS = (DOG, "cat", "horse", "sheep", "cow", "bear")
# Licencias leídas del encabezado YAML de cada ficha HF el 2026-12-10 (`license: apache-2.0`).
DETECTORS = {
    "dfine-s": dict(hf="ustc-community/dfine-small-coco", licence="ficha HF: license: apache-2.0"),
    "rtdetrv2-r18": dict(hf="PekingU/rtdetr_v2_r18vd", licence="ficha HF: license: apache-2.0"),
}


def open_rgb(path: Path):
    from PIL import Image, ImageOps

    with Image.open(path) as im:
        return ImageOps.exif_transpose(im).convert("RGB")


class Detector:
    def __init__(self, name: str):
        import torch
        from huggingface_hub import hf_hub_download
        from transformers import AutoImageProcessor, AutoModelForObjectDetection

        repo = DETECTORS[name]["hf"]
        rev = Path(hf_hub_download(repo, "config.json")).parent.name  # commit del snapshot
        self.name, self.torch = name, torch
        # Solo safetensors y sin código remoto.
        self.proc = AutoImageProcessor.from_pretrained(repo, revision=rev)
        self.model = AutoModelForObjectDetection.from_pretrained(
            repo, revision=rev, use_safetensors=True, trust_remote_code=False
        ).eval()
        id2label = self.model.config.id2label
        self.class_idx = {i: ANIMALS.index(n) for i, n in id2label.items() if n in ANIMALS}
        assert len(self.class_idx) == len(ANIMALS)
        classes = ",".join(ANIMALS)
        self.identity = (
            f"{repo}@{rev}|{self.proc!r}|exif-rgb-v1|floor={SCORE_FLOOR}|classes={classes}"
        )

    def detect_image(self, img) -> list[tuple[tuple[float, float, float, float], float, str]]:
        torch = self.torch
        with torch.inference_mode():
            out = self.model(**self.proc(images=img, return_tensors="pt"))
        res = self.proc.post_process_object_detection(
            out, threshold=SCORE_FLOOR, target_sizes=[(img.height, img.width)]
        )[0]
        return [
            (tuple(b.tolist()), float(s), ANIMALS[self.class_idx[int(lab)]])
            for b, s, lab in zip(res["boxes"], res["scores"], res["labels"], strict=True)
            if int(lab) in self.class_idx
        ]

    def latency_ms(self, img, runs=30, warmup=3) -> float:
        """Mediana, lote 1: preproceso + red + posproceso."""
        for _ in range(warmup):
            self.detect_image(img)
        ts = []
        for _ in range(runs):
            t = time.perf_counter()
            self.detect_image(img)
            ts.append(time.perf_counter() - t)
        return statistics.median(ts) * 1000


def only(dets: list, classes) -> list[tuple[tuple[float, float, float, float], float]]:
    """(caja, puntaje) de las detecciones cuya clase está en `classes`."""
    return [(b, s) for b, s, c in dets if c in classes]


def cache_load(f: Path, identity: str) -> dict:
    """{clave: array (n,6) x0,y0,x1,y1,score,clase}; vacío si falta o cambió la identidad."""
    if not f.exists():
        return {}
    with np.load(f, allow_pickle=False) as z:
        if str(z["identity"]) != identity:
            return {}
        parts = np.split(z["rows"], np.cumsum(z["counts"])[:-1]) if len(z["keys"]) else []
        return dict(zip(z["keys"].tolist(), parts, strict=True))


def cache_save(f: Path, identity: str, have: dict) -> None:
    tmp = f.with_suffix(".tmp.npz")  # atómico: una interrupción no corrompe la cache
    rows = np.concatenate([v.reshape(-1, 6) for v in have.values()] or [np.zeros((0, 6))])
    counts = np.array([len(v) for v in have.values()], dtype=np.int64)
    np.savez(tmp, identity=identity, keys=np.array(list(have)), rows=rows, counts=counts)
    os.replace(tmp, f)


def detect_all(det: Detector, paths: list[Path], cache_dir: Path, save_every=25) -> list[list]:
    """Detecciones (caja, puntaje, clase) por foto, en orden de `paths`, con cache incremental."""
    cache_dir.mkdir(parents=True, exist_ok=True)
    f = cache_dir / f"detector-{det.name}.npz"
    have = cache_load(f, det.identity)
    keys = [file_sig(p) for p in paths]
    todo = [i for i, k in enumerate(keys) if k not in have]
    print(f"[{det.name}] {len(keys) - len(todo)} en cache, {len(todo)} por calcular", flush=True)
    for n, i in enumerate(todo, 1):
        d = det.detect_image(open_rgb(paths[i]))
        have[keys[i]] = np.array(
            [[*b, s, ANIMALS.index(c)] for b, s, c in d], dtype=np.float64
        ).reshape(-1, 6)
        if n % save_every == 0:
            cache_save(f, det.identity, have)
            print(f"  {n}/{len(todo)}", flush=True)
    if todo:
        cache_save(f, det.identity, have)
    return [[(tuple(r[:4]), float(r[4]), ANIMALS[int(r[5])]) for r in have[k]] for k in keys]
