"""Exporta el detector y el modelo de embeddings a ONNX (CLA-29), con commits fijos de HF.

Uso (desde services/vision):
    uv run --group bench python -m bench.export_onnx --out models/
"""

import argparse
import os
from pathlib import Path

import timm
import torch
from transformers import AutoModelForObjectDetection

from app import pipeline as p
from bench.detect import ANIMALS


class DetectorOutputs(torch.nn.Module):
    """Solo logits y cajas; el posproceso va en numpy (app/pipeline.py)."""

    def __init__(self):
        super().__init__()
        self.net = AutoModelForObjectDetection.from_pretrained(
            p.DETECTOR_REPO,
            revision=p.DETECTOR_COMMIT,
            use_safetensors=True,
            trust_remote_code=False,
        )
        ids = sorted(i for i, n in self.net.config.id2label.items() if n in ANIMALS)
        assert tuple(ids) == p.ANIMAL_IDS, ids

    def forward(self, pixel_values):
        out = self.net(pixel_values=pixel_values)
        return out.logits, out.pred_boxes


def export(net: torch.nn.Module, side: int, outputs: list[str], path: Path) -> None:
    torch.onnx.export(
        net.eval(),
        (torch.zeros(1, 3, side, side),),
        path,
        input_names=["pixel_values"],
        output_names=outputs,
        dynamo=True,
        external_data=False,
    )


def main():
    # Los chequeos de forma de transformers (torch._check) no tienen operador ONNX.
    os.environ["TRANSFORMERS_DISABLE_TORCH_CHECK"] = "1"
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, required=True)
    out = ap.parse_args().out
    out.mkdir(parents=True, exist_ok=True)
    export(DetectorOutputs(), 640, ["logits", "pred_boxes"], out / p.DETECTOR_FILE)
    # num_classes=0: la salida es el token CLS.
    embedder = timm.create_model(
        f"hf-hub:{p.EMBEDDER_REPO}@{p.EMBEDDER_COMMIT}",
        pretrained=True,
        num_classes=0,
        img_size=224,
    )
    export(embedder, 224, ["embedding"], out / p.EMBEDDER_FILE)


if __name__ == "__main__":
    main()
