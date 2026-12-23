"""/embed sin modelos (CLA-29): sesiones de ONNX falsas, todo lo demás real."""

import base64
import hashlib
import io
import os
import struct
import threading
import time
import weakref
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
    seen = None

    def run(self, _names, feeds):
        assert feeds["pixel_values"].shape == (1, 3, 224, 224)
        self.seen = feeds["pixel_values"]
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


def encode(img: Image.Image, fmt="PNG", **save) -> bytes:
    buf = io.BytesIO()
    img.save(buf, fmt, **save)
    return buf.getvalue()


def public(body: dict) -> Image.Image:
    return Image.open(io.BytesIO(base64.b64decode(body["photo"])))


def forbid_open(monkeypatch):
    def opened(*_a, **_k):
        raise AssertionError("se llegó a Image.open")

    monkeypatch.setattr(main.Image, "open", opened)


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
    assert r.json()["bbox"] is not None


def test_multi_picture_jpeg_from_phones_is_accepted(client):
    """Muchos celulares guardan MPO: un JPEG con una segunda foto dentro."""
    data = photo("MPO", save_all=True, append_images=[Image.new("RGB", (20, 10))])
    assert Image.open(io.BytesIO(data)).format == "MPO"
    assert post(client, data).status_code == 200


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


@pytest.mark.parametrize("size", [(3600, 3500), (1, 16_385), (16_385, 1)])
def test_too_large_is_422_before_decoding(client, monkeypatch, size):
    def decoded(*_a, **_k):
        raise AssertionError("se decodificó")

    data = encode(Image.new("1", size))
    monkeypatch.setattr(main, "_rgb", decoded)
    r = post(client, data)
    assert r.status_code == 422
    assert r.json() == {"detail": "image_too_large"}


def test_a_12_megapixel_phone_photo_fits(client):
    assert post(client, encode(Image.new("1", (4032, 3024)))).status_code == 200


def progressive_with_scans(n: int) -> bytes:
    """JPEG progresivo real con el último barrido repetido hasta tener `n`."""
    noise = np.random.default_rng(0).integers(0, 256, (64, 64, 3), dtype=np.uint8)
    data = encode(Image.fromarray(noise), "JPEG", progressive=True)
    extra = n - data.count(b"\xff\xda")
    last = data[data.rindex(b"\xff\xda") : -2]
    return data[:-2] + last * extra + data[-2:]


def jpeg_with_exif_segments(n: int) -> bytes:
    segment = b"\xff\xe1" + struct.pack(">H", 2 + 6 + 8) + b"Exif\0\0" + b"\0" * 8
    data = photo()
    return data[:2] + segment * n + data[2:]


@pytest.mark.parametrize(
    "build, limit",
    [(progressive_with_scans, 100), (jpeg_with_exif_segments, 200)],
    ids=["barridos", "exif"],
)
def test_hostile_jpeg_is_422_before_pillow_opens_it(client, monkeypatch, build, limit):
    assert post(client, build(limit)).status_code == 200
    data = build(limit + 1)
    forbid_open(monkeypatch)
    r = post(client, data)
    assert r.status_code == 422
    assert r.json() == {"detail": "image_too_complex"}


def test_source_image_is_released_before_inference(client, monkeypatch):
    opened, alive = [], []
    real_open = Image.open

    def spy(*args, **kwargs):
        im = real_open(*args, **kwargs)
        opened.append(weakref.ref(im))
        return im

    def pipeline(_img):
        alive.extend(ref() for ref in opened if ref() is not None)
        return {}

    data = photo()
    monkeypatch.setattr(main.Image, "open", spy)
    client.app.state.pipeline = pipeline
    assert post(client, data).status_code == 200
    assert opened and not alive


def damaged_exif() -> bytes:
    """Orientación 6 legible y XResolution con tipo ASCII: exif_transpose falla al reescribir."""
    entries = [(0x0112, 3, 1, struct.pack("<HH", 6, 0)), (0x011A, 2, 4, b"abc\0")]
    ifd = b"".join(struct.pack("<HHI4s", *e) for e in entries)
    return b"Exif\0\0II*\0" + struct.pack("<IH", 8, len(entries)) + ifd + bytes(4)


def test_damaged_exif_with_good_pixels_is_accepted_and_rotated(client):
    body = post(client, photo(size=(200, 100), exif=damaged_exif())).json()
    assert (body["width"], body["height"]) == (100, 200)


def test_unreadable_orientation_leaves_the_photo_as_is(client, monkeypatch):
    def broken(_self):
        raise ValueError("EXIF ilegible")

    data = photo(size=(200, 100))
    monkeypatch.setattr(main.Image.Image, "getexif", broken)
    body = post(client, data).json()
    assert (body["width"], body["height"]) == (200, 100)


def test_16_bit_png_is_scaled_not_clipped(client):
    gray = Image.fromarray(np.full((100, 200), 32_768, dtype=np.uint16))
    out = public(post(client, encode(gray)).json()).convert("RGB")
    assert out.getpixel((50, 50)) == pytest.approx((128, 128, 128), abs=3)


def test_photo_has_no_metadata(client):
    exif = Image.Exif()
    exif[0x010F] = "marca-secreta"
    exif[0x8825] = {1: "S", 2: (17.0, 23.0, 30.0), 3: "W", 4: (66.0, 9.0, 0.0)}  # GPS
    for fmt in ("JPEG", "PNG", "WEBP"):
        data = photo(fmt, exif=exif, icc_profile=b"perfil-secreto" * 100, xmp=b"<x>xmp-secreto</x>")
        assert b"secreto" in data or fmt == "PNG"
        body = post(client, data).json()
        raw = base64.b64decode(body["photo"])
        out = public(body)
        assert out.format == "WEBP"
        assert not out.getexif() and not {"exif", "icc_profile", "xmp"} & out.info.keys()
        for chunk in (b"EXIF", b"ICCP", b"XMP ", b"secret"):
            assert chunk not in raw


def test_photo_is_never_over_200_kb(client):
    noise = np.random.default_rng(0).integers(0, 256, (1000, 1000, 3), dtype=np.uint8)
    r = post(client, encode(Image.fromarray(noise)))
    assert r.status_code == 200
    assert len(base64.b64decode(r.json()["photo"])) <= 200_000


@pytest.mark.parametrize(
    "size, expected", [((4032, 3024), (1080, 810)), ((3024, 4032), (810, 1080)), ((200, 100),) * 2]
)
def test_photo_long_side_is_1080_and_never_upscaled(client, size, expected):
    body = post(client, photo(size=size)).json()
    assert public(body).size == expected
    assert (body["width"], body["height"]) == size  # el tamaño informado es el de la foto recibida


def test_photo_is_already_rotated(client):
    img = Image.new("RGB", (200, 100), "blue")
    img.paste((255, 0, 0), (0, 0, 100, 100))  # mitad izquierda roja
    exif = Image.Exif()
    exif[0x0112] = 6
    out = public(post(client, encode(img, "JPEG", exif=exif, quality=95)).json()).convert("RGB")
    assert out.size == (100, 200)
    assert out.getpixel((50, 30)) == pytest.approx((255, 0, 0), abs=15)  # ahora arriba
    assert out.getpixel((50, 170)) == pytest.approx((0, 0, 255), abs=15)


@pytest.mark.parametrize(
    "data, colour",
    [
        (encode(Image.new("CMYK", (64, 64), (0, 255, 255, 0)), "JPEG"), (255, 0, 0)),
        (encode(Image.new("RGBA", (64, 64), (0, 0, 0, 0))), (255, 255, 255)),
        (encode(Image.new("LA", (64, 64), (0, 0))), (255, 255, 255)),
        (encode(Image.new("P", (64, 64), 0), transparency=0), (255, 255, 255)),
        (encode(Image.new("RGB", (64, 64), (0, 0, 0)), transparency=(0, 0, 0)), (255, 255, 255)),
    ],
    ids=["cmyk", "rgba", "la", "paleta", "rgb-trns"],
)
def test_photo_colours(client, data, colour):
    out = public(post(client, data).json()).convert("RGB")
    assert out.getpixel((32, 32)) == pytest.approx(colour, abs=8)


def test_animated_webp_uses_the_first_frame(client):
    frames = [Image.new("RGB", (64, 64), c) for c in ("red", "blue")]
    data = encode(frames[0], "WEBP", save_all=True, append_images=frames[1:], duration=100)
    assert Image.open(io.BytesIO(data)).n_frames == 2
    out = public(post(client, data).json()).convert("RGB")
    assert getattr(out, "n_frames", 1) == 1
    assert out.getpixel((32, 32)) == pytest.approx((255, 0, 0), abs=8)


@pytest.mark.parametrize("fmt", ["JPEG", "WEBP"])
def test_large_icc_profile_is_accepted_and_dropped(client, fmt):
    r = post(client, photo(fmt, icc_profile=os.urandom(2_000_000)))
    assert r.status_code == 200
    assert "icc_profile" not in public(r.json()).info


def test_pillow_decompression_bomb_is_422(client):
    ihdr = b"IHDR" + struct.pack(">IIBBBBB", 100_000, 100_000, 8, 2, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + struct.pack(">I", 13) + ihdr + struct.pack(">I", zlib.crc32(ihdr))
    png += struct.pack(">I", 0) + b"IDAT" + struct.pack(">I", zlib.crc32(b"IDAT"))
    assert post(client, png).status_code == 422


def test_response(client):
    body = post(client, photo(size=(200, 100))).json()
    assert body.keys() == {
        "bbox",
        "score",
        "embedding",
        "model_version",
        "width",
        "height",
        "photo",
    }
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


def noisy_png() -> tuple[Image.Image, bytes]:
    noise = np.random.default_rng(0).integers(0, 256, (240, 320, 3), dtype=np.uint8)
    img = Image.fromarray(noise)
    return img, encode(img)


@pytest.mark.parametrize("detector", [FakeDetector(logit=-2.0), FakeDetector(label=PERSON)])
def test_without_animal_embeds_the_full_photo(client, detector):
    embedder = FakeEmbedder()
    client.app.state.pipeline = Pipeline(detector, embedder)
    img, data = noisy_png()
    body = post(client, data).json()
    assert body["bbox"] is None and body["score"] is None
    assert len(body["embedding"]) == 384 and body["photo"]
    np.testing.assert_array_equal(embedder.seen, embedder_input(img))


def found(client, detector) -> bool:
    client.app.state.pipeline = Pipeline(detector, FakeEmbedder())
    return post(client, photo()).json()["bbox"] is not None


def logit(p: float) -> float:
    return float(np.log(p / (1 - p)))


def test_threshold_is_the_calibrated_one(client):
    assert found(client, FakeDetector(logit=logit(0.1490)))
    assert not found(client, FakeDetector(logit=logit(0.1466)))


@pytest.mark.parametrize(
    "label, animal",
    [(i, True) for i in (15, 16, 17, 18, 19, 21)] + [(i, False) for i in (0, 14, 20)],
)
def test_the_six_animal_classes(client, label, animal):
    assert found(client, FakeDetector(label=label)) is animal


class Logits(FakeDetector):
    def __init__(self, scores: dict[tuple[int, int], float]):
        super().__init__()
        self.scores = scores

    def run(self, _names, _feeds):
        logits, boxes = super().run(_names, _feeds)
        logits[:] = -20.0
        boxes[:] = (0.5, 0.5, 0.5, 0.5)
        for (query, label), value in self.scores.items():
            logits[0, query, label] = value
        return [logits, boxes]


def test_topk_is_over_query_and_class_pairs(client):
    # como transformers: la segunda clase de una consulta también cuenta...
    assert found(client, Logits({(7, PERSON): 3.0, (7, DOG): 1.0}))
    # ...pero solo entran los 300 pares mejores
    crowd = {(q, PERSON): 3.0 for q in range(300)}
    assert not found(client, Logits(crowd | {(7, DOG): 1.0}))


def test_only_one_inference_at_a_time(client):
    inside, peak, lock = 0, 0, threading.Lock()

    def slow(_img):
        nonlocal inside, peak
        with lock:
            inside += 1
            peak = max(peak, inside)
        time.sleep(0.3)
        with lock:
            inside -= 1
        return {}

    client.app.state.pipeline = slow
    threads = [threading.Thread(target=post, args=(client, photo())) for _ in range(2)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert peak == 1


def test_health_answers_during_inference(client):
    entered, release = threading.Event(), threading.Event()

    def slow(_img):
        entered.set()
        release.wait(5)
        return {}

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


def test_detector_input_matches_torchvision_bit_for_bit():
    y, x, c = np.meshgrid(np.arange(701), np.arange(1003), np.arange(3), indexing="ij")
    img = Image.fromarray(((x * x * 7 + y * 13 + x * y + c * 101) % 256).astype(np.uint8))
    got = np.rint(detector_input(img)[0] * 255).astype(np.uint8)
    # sha256 de torchvision.transforms.v2.functional.resize(bilinear, antialias) sobre esa imagen
    assert hashlib.sha256(got.tobytes()).hexdigest() == (
        "ce17b86039e60dbcf8a775ba0053359ed366fbdf46d27b75160f4951b08c0778"
    )


@pytest.mark.parametrize("size", [(1, 6000), (6000, 1)])
def test_slivers_are_cut_to_10_to_1_before_resizing(monkeypatch, size):
    real = Image.Image.resize

    def resize(self, new, *args, **kwargs):
        assert max(new) <= 10 * 256, new  # sin el recorte pediría 256 x 1.536.000
        return real(self, new, *args, **kwargs)

    img = Image.new("RGB", size)
    monkeypatch.setattr(Image.Image, "resize", resize)
    embedder_input(img)
