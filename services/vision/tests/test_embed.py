"""/embed sin modelos (CLA-29): sesiones de ONNX falsas, todo lo demás real."""

import io
import os
import struct
import threading
import zlib

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app import main
from app.pipeline import MODEL_VERSION, Pipeline, detector_input, embedder_input

AUTH = {"Authorization": "Bearer s3cret"}
DOG, PERSON = 16, 0


class FakeDetector:
    """Una sola detección, centrada y de la mitad de la foto."""

    def __init__(self, label=DOG, logit=5.0):
        self.label, self.logit = label, logit

    def run(self, _names, _feeds):
        logits = np.full((1, 300, 80), -20.0, dtype=np.float32)
        boxes = np.zeros((1, 300, 4), dtype=np.float32)
        logits[0, 7, self.label] = self.logit
        boxes[0, 7] = (0.5, 0.5, 0.5, 0.5)
        return [logits, boxes]


class FakeEmbedder:
    def run(self, _names, feeds):
        assert feeds["pixel_values"].shape == (1, 3, 224, 224)
        return [np.arange(1, 385, dtype=np.float32)[None]]


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("VISION_SECRET", "s3cret")
    fake = Pipeline(FakeDetector(), FakeEmbedder())
    monkeypatch.setattr(main.Pipeline, "load", lambda _dir: fake)
    with TestClient(main.app) as c:
        yield c


def photo(fmt="JPEG", size=(200, 100), **save) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, (90, 60, 30)).save(buf, fmt, **save)
    return buf.getvalue()


def post(client, data, headers=AUTH):
    return client.post("/embed", content=data, headers=headers)


def test_onnxruntime_telemetry_is_off():
    assert os.environ["ORT_DISABLE_TELEMETRY"] == "1"


@pytest.mark.parametrize("secret", [None, "", "   "])
def test_does_not_start_without_secret(monkeypatch, secret):
    if secret is None:
        monkeypatch.delenv("VISION_SECRET", raising=False)
    else:
        monkeypatch.setenv("VISION_SECRET", secret)
    with pytest.raises(RuntimeError, match="VISION_SECRET"), TestClient(main.app):
        pass


def test_health_open_and_docs_off(client):
    assert client.get("/health").json() == {"status": "ok"}
    for path in ("/docs", "/redoc", "/openapi.json"):
        assert client.get(path).status_code == 404


@pytest.mark.parametrize(
    "value", [None, "", "s3cret", "Bearer nope", "Bearer s3cre", "bearer s3cret", "Bearer ñ"]
)
def test_bad_secret_is_401(client, value):
    headers = {} if value is None else {"Authorization": value.encode("latin-1")}
    r = post(client, photo(), headers)
    assert r.status_code == 401
    assert r.json() == {"detail": "unauthorized"}


def test_auth_is_checked_before_the_body(client):
    assert post(client, b"0" * (main.MAX_BYTES + 1), {}).status_code == 401


def test_body_limit(client):
    assert post(client, b"0" * (main.MAX_BYTES + 1)).status_code == 413
    # sin Content-Length (chunked): se corta al leer el stream
    chunks = (b"0" * 1024 * 1024 for _ in range(5))
    assert post(client, chunks).status_code == 413
    assert post(client, b"0" * main.MAX_BYTES).status_code == 415  # el tope exacto pasa


@pytest.mark.parametrize("fmt", ["JPEG", "PNG", "WEBP"])
def test_accepted_formats(client, fmt):
    r = post(client, photo(fmt))
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_multi_picture_jpeg_from_phones_is_accepted(client):
    """Muchos celulares guardan MPO: un JPEG con una segunda foto dentro."""
    data = photo("MPO", save_all=True, append_images=[Image.new("RGB", (20, 10))])
    assert Image.open(io.BytesIO(data)).format == "MPO"
    assert post(client, data).json()["status"] == "ok"


@pytest.mark.parametrize("data", [b"", b"hola", photo("GIF"), photo("BMP"), b"<svg/>"])
def test_other_formats_are_415_whatever_the_content_type(client, data):
    r = post(client, data, {**AUTH, "Content-Type": "image/jpeg"})
    assert r.status_code == 415
    assert r.json() == {"detail": "unsupported_format"}


@pytest.mark.parametrize("fmt", ["JPEG", "PNG", "WEBP"])
def test_truncated_image_is_422(client, fmt):
    data = photo(fmt, size=(640, 480))
    r = post(client, data[: len(data) // 2])
    assert r.status_code == 422
    assert r.json() == {"detail": "invalid_image"}


@pytest.mark.parametrize("size", [(5001, 5000), (1, 16_385), (16_385, 1)])
def test_too_large_is_422_before_decoding(client, monkeypatch, size):
    def decoded(*_a, **_k):
        raise AssertionError("se decodificó")

    monkeypatch.setattr(main.ImageOps, "exif_transpose", decoded)
    buf = io.BytesIO()
    Image.new("1", size).save(buf, "PNG")
    r = post(client, buf.getvalue())
    assert r.status_code == 422
    assert r.json() == {"detail": "image_too_large"}


def test_pillow_decompression_bomb_is_422(client):
    ihdr = b"IHDR" + struct.pack(">IIBBBBB", 100_000, 100_000, 8, 2, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + struct.pack(">I", 13) + ihdr + struct.pack(">I", zlib.crc32(ihdr))
    png += struct.pack(">I", 0) + b"IDAT" + struct.pack(">I", zlib.crc32(b"IDAT"))
    assert post(client, png).status_code == 422


def test_ok_response(client):
    body = post(client, photo(size=(200, 100))).json()
    # caja (50,25,150,75) + 10 % por lado = (40,20,160,80) sobre 200x100
    assert body["bbox"] == pytest.approx([0.2, 0.2, 0.8, 0.8], abs=1e-6)
    assert (body["width"], body["height"]) == (200, 100)
    assert body["model_version"] == MODEL_VERSION
    assert body["score"] == pytest.approx(1 / (1 + np.exp(-5.0)))
    assert len(body["embedding"]) == 384
    assert np.linalg.norm(body["embedding"]) == pytest.approx(1.0, abs=1e-5)


def test_exif_orientation(client):
    exif = Image.Exif()
    exif[0x0112] = 6  # girar 90°: 200x100 guardada se ve 100x200
    body = post(client, photo(size=(200, 100), exif=exif)).json()
    assert (body["width"], body["height"]) == (100, 200)
    assert body["bbox"] == pytest.approx([0.2, 0.2, 0.8, 0.8], abs=1e-6)


@pytest.mark.parametrize("detector", [FakeDetector(logit=-2.0), FakeDetector(label=PERSON)])
def test_rejected(client, detector):
    client.app.state.pipeline = Pipeline(detector, FakeEmbedder())
    assert post(client, photo()).json() == {
        "status": "rejected",
        "reason": "no_dog",
        "model_version": MODEL_VERSION,
        "width": 200,
        "height": 100,
    }


def test_health_answers_during_inference(client):
    entered, release = threading.Event(), threading.Event()

    def slow(_img):
        entered.set()
        release.wait(5)
        return {"status": "ok"}

    client.app.state.pipeline = slow
    worker = threading.Thread(target=post, args=(client, photo()))
    worker.start()
    try:
        assert entered.wait(5)
        assert client.get("/health").status_code == 200
        assert worker.is_alive()  # /health no esperó a que terminara /embed
    finally:
        release.set()
        worker.join()


@pytest.mark.parametrize("size", [(1, 6000), (6000, 1), (1, 1), (640, 480)])
def test_embedder_input_shape_even_for_slivers(size):
    assert embedder_input(Image.new("RGB", size)).shape == (1, 3, 224, 224)


@pytest.mark.parametrize("size", [(1, 1), (2, 3000), (300, 200), (1600, 1200)])
def test_detector_input_is_bilinear_within_one_level_of_pillow(size):
    """La igualdad exacta con torchvision se comprueba en bench/parity_onnx.py."""
    noise = np.random.default_rng(0).integers(0, 256, (size[1], size[0], 3), dtype=np.uint8)
    img = Image.fromarray(noise)
    got = detector_input(img)
    pil = np.asarray(img.resize((640, 640), Image.Resampling.BILINEAR), dtype=np.float32) / 255
    assert got.shape == (1, 3, 640, 640)
    assert np.abs(got[0].transpose(1, 2, 0) - pil).max() <= 1.001 / 255
