import hmac
import os
from contextlib import asynccontextmanager
from io import BytesIO
from pathlib import Path

import anyio
from fastapi import FastAPI, HTTPException, Request
from PIL import Image, ImageOps, UnidentifiedImageError

from app.pipeline import Pipeline

MAX_BYTES = 3 * 1024 * 1024  # tope del bucket `originals`
MAX_PIXELS = 25_000_000  # cubre los 24 MP de un celular; decodificado son ~75 MB
MAX_SIDE = 16_384  # una tira de 1 x 25 M px pasa el tope de píxeles y revienta al redimensionar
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


def _process(pipeline: Pipeline, data: bytes) -> dict:
    try:
        # El formato sale de los bytes, nunca del Content-Type.
        with Image.open(BytesIO(data), formats=["JPEG", "PNG", "WEBP"]) as im:
            # Solo se leyó la cabecera: se rechaza antes de decodificar.
            if im.width * im.height > MAX_PIXELS or max(im.size) > MAX_SIDE:
                raise HTTPException(422, "image_too_large")
            img = ImageOps.exif_transpose(im).convert("RGB")
    except HTTPException:
        raise
    except UnidentifiedImageError:
        raise HTTPException(415, "unsupported_format") from None
    except Exception:  # cualquier fallo de Pillow con bytes ajenos
        raise HTTPException(422, "invalid_image") from None
    return pipeline(img)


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
