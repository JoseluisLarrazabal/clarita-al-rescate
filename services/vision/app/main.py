import base64
import hmac
import os
from contextlib import asynccontextmanager
from io import BytesIO
from pathlib import Path

import anyio
import numpy as np
from fastapi import FastAPI, HTTPException, Request
from PIL import Image, UnidentifiedImageError

from app.pipeline import Pipeline

MAX_BYTES = 3 * 1024 * 1024  # tope del bucket `originals`
MAX_PIXELS = 12_500_000  # entra 4032x3024 (la app reduce antes); con 25 MP se agotaba 1 GiB
MAX_SIDE = 16_384  # una tira de 1 x 25 M px pasa el tope de píxeles y revienta al redimensionar
# JPEG hostil: miles de barridos (minutos de CPU) o de segmentos Exif (Pillow los une en tiempo
# cuadrático). Se cuentan en todo el archivo (miniaturas, segunda foto MPO), así que son holgados:
# un progresivo normal trae de 10 a 18 barridos. 100 barridos a 12,5 MP cuestan ~0,8 s de CPU.
MAX_JPEG_SCANS, MAX_EXIF_SEGMENTS = 100, 200
PHOTO_SIDE, PHOTO_BYTES = 1080, 200_000  # derivada pública; el bucket `photos` admite 204.800
TURNS = {  # orientación EXIF -> giro, como ImageOps.exif_transpose
    2: Image.Transpose.FLIP_LEFT_RIGHT,
    3: Image.Transpose.ROTATE_180,
    4: Image.Transpose.FLIP_TOP_BOTTOM,
    5: Image.Transpose.TRANSPOSE,
    6: Image.Transpose.ROTATE_270,
    7: Image.Transpose.TRANSVERSE,
    8: Image.Transpose.ROTATE_90,
}
MODELS_DIR = Path(__file__).resolve().parents[1] / "models"


@asynccontextmanager
async def lifespan(app: FastAPI):
    secret = os.environ.get("VISION_SECRET", "").strip()
    if not secret:  # falla cerrado
        raise RuntimeError("Falta la variable de entorno VISION_SECRET")
    app.state.authorization = f"Bearer {secret}".encode()
    app.state.pipeline = Pipeline.load(MODELS_DIR)
    # Una inferencia a la vez: acota la RAM; las demás esperan sin ocupar hilos.
    app.state.limiter = anyio.CapacityLimiter(1)
    yield


app = FastAPI(
    title="Clarita vision", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None
)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


def _rgb(im: Image.Image) -> Image.Image:
    if im.mode.startswith("I"):  # PNG gris de 16 bits: convert() lo satura a blanco
        return Image.fromarray((np.asarray(im) >> 8).astype(np.uint8)).convert("RGB")
    if im.has_transparency_data:  # sobre blanco; convert() dejaría ver el negro de debajo
        rgba = im if im.mode == "RGBA" else im.convert("RGBA")
        img = Image.new("RGB", im.size, "white")
        img.paste(rgba, mask=rgba)
        return img
    return im.convert("RGB")


def _decode(data: bytes) -> Image.Image:
    """RGB ya girada según EXIF. La imagen de origen muere aquí, antes de inferir."""
    if data.startswith(b"\xff\xd8") and (
        data.count(b"\xff\xda") > MAX_JPEG_SCANS or data.count(b"Exif\0\0") > MAX_EXIF_SEGMENTS
    ):
        raise HTTPException(422, "image_too_complex")
    try:
        # El formato sale de los bytes, nunca del Content-Type.
        with Image.open(BytesIO(data), formats=["JPEG", "PNG", "WEBP"]) as im:
            # Solo se leyó la cabecera: se rechaza antes de decodificar.
            if im.width * im.height > MAX_PIXELS or max(im.size) > MAX_SIDE:
                raise HTTPException(422, "image_too_large")
            im.load()
            img = _rgb(im)
            try:
                # Solo se lee la orientación: exif_transpose reescribe todo el EXIF y falla
                # con bloques dañados aunque los píxeles estén sanos.
                turn = TURNS.get(im.getexif().get(0x0112))
            except Exception:
                turn = None
        return img if turn is None else img.transpose(turn)
    except HTTPException:
        raise
    except UnidentifiedImageError:
        raise HTTPException(415, "unsupported_format") from None
    except Exception:  # cualquier fallo de Pillow con bytes ajenos
        raise HTTPException(422, "invalid_image") from None


def _public_photo(img: Image.Image) -> bytes:
    """WebP sin metadatos, lado mayor <= 1080 sin ampliar, y <= 200 KB."""
    side = PHOTO_SIDE
    while True:
        small = img.copy()
        small.thumbnail((side, side), Image.Resampling.LANCZOS)
        for quality in (80, 65, 50):
            out = BytesIO()
            small.save(out, "WEBP", quality=quality)  # Pillow no copia EXIF, ICC ni XMP
            if out.tell() <= PHOTO_BYTES:
                return out.getvalue()
        side = side * 3 // 4


def _process(pipeline: Pipeline, data: bytes) -> dict:
    img = _decode(data)
    result = pipeline(img)
    return {**result, "photo": base64.b64encode(_public_photo(img)).decode("ascii")}


@app.post("/embed")
async def embed(request: Request) -> dict:
    state = request.app.state
    given = request.headers.get("authorization", "").encode("latin-1")
    if not hmac.compare_digest(given, state.authorization):
        raise HTTPException(401, "unauthorized")
    data = bytearray()
    async for chunk in request.stream():  # se corta al leer: Content-Length puede mentir o faltar
        data += chunk
        if len(data) > MAX_BYTES:
            raise HTTPException(413, "too_large")
    return await anyio.to_thread.run_sync(
        _process, state.pipeline, bytes(data), limiter=state.limiter
    )
