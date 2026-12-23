# Servicio de visión (CLA-29). La etapa `export` usa torch; la final solo lleva ONNX Runtime.
FROM python:3.12-slim-bookworm AS base
COPY --from=ghcr.io/astral-sh/uv:0.11.26 /uv /usr/local/bin/uv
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

FROM python:3.12-slim-bookworm
WORKDIR /app
COPY --from=deps /app/.venv .venv
COPY --from=export /models models
COPY app app
ENV PATH=/app/.venv/bin:$PATH PORT=8080
USER 10001:10001
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port \"$PORT\""]
