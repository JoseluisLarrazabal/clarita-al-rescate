"""/embed con los modelos reales y 10 fotos fijas CC0 (tests/fixtures/SOURCES.md).

Sin `models/` (bench/export_onnx.py) se saltan. Con `VISION_URL` corren contra un servicio ya
levantado (así prueba CI la imagen) usando `VISION_SECRET`.
"""

import os
from pathlib import Path

import httpx
import numpy as np
import pytest
from fastapi.testclient import TestClient

from app import main
from app.pipeline import DETECTOR_FILE, EMBEDDER_FILE, MODEL_VERSION

URL = os.environ.get("VISION_URL")
SECRET = os.environ.get("VISION_SECRET", "test-secret")
FIXTURES = Path(__file__).parent / "fixtures"

pytestmark = pytest.mark.skipif(
    not URL and not all((main.MODELS_DIR / f).exists() for f in (DETECTOR_FILE, EMBEDDER_FILE)),
    reason="sin modelos exportados ni VISION_URL",
)

# Referencia del pipeline, comprobada contra torch con bench/parity_onnx.py:
# caja normalizada (perros) y primeros 4 valores del embedding.
DOGS = {
    "perro-01": (
        [0.0, 0.0, 0.5758, 1.0],
        [-0.0263, -0.0624, 0.0861, 0.0544],
    ),
    "perro-02": (
        [0.4147, 0.2218, 1.0, 0.7103],
        [0.045, -0.0324, -0.0364, 0.0347],
    ),
    "perro-03": (
        [0.028, 0.2277, 0.9315, 0.9054],
        [0.0088, -0.004, -0.027, 0.1487],
    ),
    "perro-04": (
        [0.0, 0.0, 1.0, 1.0],
        [-0.0045, -0.0373, -0.0489, -0.0439],
    ),
    "perro-05": (
        [0.287, 0.2631, 0.9498, 0.7529],
        [-0.0101, -0.0616, 0.032, 0.0303],
    ),
    "perro-06": (
        [0.1248, 0.3528, 1.0, 0.8796],
        [-0.0639, -0.03, -0.0433, -0.0219],
    ),
    "perro-07": (
        [0.2799, 0.1491, 0.7246, 0.8825],
        [0.031, -0.0361, 0.0492, 0.0395],
    ),
    "perro-08": (
        [0.0, 0.0386, 0.8084, 1.0],
        [0.0157, -0.0247, -0.0279, 0.0719],
    ),
}
NO_ANIMAL = {
    "sin-01": [-0.0319, -0.0264, 0.031, -0.0589],
    "sin-02": [-0.0778, -0.0175, -0.007, -0.0251],
}


@pytest.fixture(scope="module")
def client():
    if URL:
        with httpx.Client(base_url=URL, timeout=60) as c:
            yield c
        return
    with pytest.MonkeyPatch.context() as mp:
        mp.setenv("VISION_SECRET", SECRET)
        with TestClient(main.app) as c:
            yield c


def embed(client, name: str) -> dict:
    r = client.post(
        "/embed",
        content=(FIXTURES / f"{name}.jpg").read_bytes(),
        headers={"Authorization": f"Bearer {SECRET}"},
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["model_version"] == MODEL_VERSION
    return body


def check_embedding(body: dict, head: list[float]) -> None:
    assert len(body["embedding"]) == 384
    assert np.linalg.norm(body["embedding"]) == pytest.approx(1.0, abs=1e-5)
    assert body["embedding"][:4] == pytest.approx(head, abs=0.002)


@pytest.mark.parametrize("name", DOGS)
def test_dog(client, name):
    bbox, head = DOGS[name]
    body = embed(client, name)
    assert body["bbox"] == pytest.approx(bbox, abs=0.005)
    check_embedding(body, head)


@pytest.mark.parametrize("name", NO_ANIMAL)
def test_no_animal(client, name):
    body = embed(client, name)
    assert body["bbox"] is None and body["score"] is None
    check_embedding(body, NO_ANIMAL[name])
