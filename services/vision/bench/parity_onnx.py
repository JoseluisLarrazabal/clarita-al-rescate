"""Paridad del pipeline ONNX (app/pipeline.py) contra el de torch del benchmark (CLA-29).

Uso (desde services/vision, con models/ ya exportado):
    uv run --group bench python -m bench.parity_onnx \
        --tulum ~/datasets/clarita-proxy/tulum/fotos

Compara las fotos de tests/fixtures y 20 de Tulum (solo lectura). Falla si el coseno baja de
0,999, si la caja principal se mueve más de 2 px o si solo uno de los dos ve un animal.
"""

import argparse
from pathlib import Path

import numpy as np

from app import pipeline as p
from app.crop import choose_dog
from bench.detect import ANIMALS, Detector, only, open_rgb
from bench.run_benchmark import build_model, spaced
from bench.run_tulum import int_box

MIN_COSINE, MAX_BOX_PX = 0.999, 2.0
ROOT = Path(__file__).resolve().parents[1]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tulum", type=Path, required=True)
    ap.add_argument("--models", type=Path, default=ROOT / "models")
    a = ap.parse_args()

    onnx = p.Pipeline.load(a.models)
    det = Detector("dfine-s")
    pre, fwd, identity = build_model("dinov2-s14")
    assert p.DETECTOR_COMMIT in det.identity, det.identity
    assert p.EMBEDDER_COMMIT in identity, identity

    fixtures = sorted((ROOT / "tests" / "fixtures").glob("*.jpg"))
    tulum = spaced(sorted(a.tulum.expanduser().glob("*.jpg")), 20)
    assert len(fixtures) == 10 and len(tulum) == 20, (len(fixtures), len(tulum))

    cosines, box_px, rel_px, mismatches = [], [], [], []
    for path in fixtures + tulum:
        img = open_rgb(path)
        ref = choose_dog(only(det.detect_image(img), ANIMALS), p.THRESHOLD, img.size)
        got = onnx(img)
        if (ref is None) != (got["bbox"] is None):
            mismatches.append(path.name)
            print(f"{path.name:40} desacuerdo: torch={ref is not None} onnx={got['bbox']}")
            continue
        # Sin animal, el benchmark embebe la foto completa (bench/run_tulum.py).
        emb = fwd([pre(img if ref is None else img.crop(int_box(ref.main)))])[0]
        cos = float(np.dot(emb / np.linalg.norm(emb), got["embedding"]))
        cosines.append(cos)
        if ref is None:
            print(f"{path.name:40} coseno={cos:.6f} sin animal (foto completa)")
            continue
        w, h = img.size
        diff = float(np.abs(np.array(got["bbox"]) * (w, h, w, h) - ref.main).max())
        box_px.append(diff)
        rel_px.append(diff / max(w, h))
        print(f"{path.name:40} coseno={cos:.6f} caja={diff:.3f}px ({w}x{h})")

    print(
        f"\nfotos={len(fixtures) + len(tulum)} comparadas={len(cosines)} con caja={len(box_px)} "
        f"coseno_min={min(cosines):.6f} caja_max={max(box_px):.3f}px "
        f"caja_max_relativa={max(rel_px):.5f} desacuerdos={mismatches}"
    )
    if mismatches or min(cosines) < MIN_COSINE or max(box_px) > MAX_BOX_PX:
        raise SystemExit("PARIDAD: FALLA")
    print("PARIDAD: OK")


if __name__ == "__main__":
    main()
