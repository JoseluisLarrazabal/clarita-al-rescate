# Clarita al Rescate

App para reunir perros de la calle con sus dueños: quien ve un perrito le toma una foto, quien perdió el suyo publica un aviso, y un buscador por similitud visual sugiere candidatos.

Piloto: Cochabamba, Bolivia.

Qué es y qué no es: [`docs/PRODUCT.md`](docs/PRODUCT.md). Documentación en [`docs/`](docs/). Estado y próximos pasos en [`docs/handoff.md`](docs/handoff.md).

## Desarrollo

Requisitos: Node 24 (`.nvmrc`), pnpm 11, [uv](https://docs.astral.sh/uv/) y Docker (para Supabase local, más adelante).

```bash
pnpm install                 # dependencias JS (apps/*, packages/*)
pnpm typecheck               # tsc en todos los paquetes (turbo)
pnpm lint
pnpm test
pnpm build                   # bundle de Android sin credenciales (apps/mobile/dist)
pnpm --filter @clarita/mobile start   # Expo dev server

cd services/vision           # servicio Python, fuera del workspace pnpm
uv sync && uv run ruff check . && uv run pytest
```
