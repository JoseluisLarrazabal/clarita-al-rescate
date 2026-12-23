# Servicio de visión (CLA-29). La etapa `export` usa torch; la final solo lleva ONNX Runtime.
# Imágenes por digest (python:3.12-slim-bookworm y uv:0.11.26): subirlas a mano.
FROM python:3.12-slim-bookworm@sha256:632b142d1919e68b62ff253ce73cec78dc0ea7ae7809f096f50e36311ac3d0b2 AS python
FROM ghcr.io/astral-sh/uv:0.11.26@sha256:3d868e555f8f1dbc324afa005066cd11e1053fc4743b9808ca8025283e65efa5 AS uv

FROM python AS base
COPY --from=uv /uv /usr/local/bin/uv
WORKDIR /app
ENV UV_PYTHON_DOWNLOADS=never UV_NO_CACHE=1 UV_LINK_MODE=copy
COPY pyproject.toml uv.lock ./

FROM base AS export
RUN uv sync --locked --no-dev --group bench
COPY app app
COPY bench bench
RUN HF_HOME=/tmp/hf .venv/bin/python -m bench.export_onnx --out /models

FROM base AS deps
RUN uv sync --locked --no-dev --compile-bytecode

FROM python
WORKDIR /app
COPY --from=deps /app/.venv .venv
COPY --from=export /models models
COPY app app
ENV PATH=/app/.venv/bin:$PATH PORT=8080
USER 10001:10001
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port \"$PORT\""]
