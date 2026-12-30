# Clarita al Rescate — reglas del repo

App para reunir perros perdidos con su familia. Piloto en Cochabamba. El producto ya está definido: **se construye lo que dicen estos documentos, no una versión mejorada de ellos.**

## Antes de escribir código
1. Estado y siguiente paso: `docs/handoff.md`.
2. Lee lo que toca tu cambio:

| Si cambias… | Lee |
|---|---|
| Cualquier función | `docs/PRODUCT.md` (alcance y vocabulario) y `docs/INVARIANTS.md` |
| Algo sin respuesta escrita | `docs/PRINCIPLES.md` |
| Pantallas o estilos | `docs/DESIGN.md`, `docs/ux-flows.md`, `docs/accesibilidad.md` |
| Textos | `docs/brand.md`, sección Microcopy; el código los lee de `apps/mobile/lib/textos.ts` |
| Base, permisos o fotos | `docs/architecture.md`, `supabase/README.md` |
| Una decisión técnica ya tomada | `docs/adr/` |

## No se cambia sin el CTO
- El alcance, "Lo que no es", un principio, un invariante o la dirección visual. Se propone con motivo; no se implementa primero.
- Una función, pantalla, estado, color o texto que no está en los documentos no se agrega "de paso".
- Documento y código cambian en el mismo PR. Si ya se contradicen, avisa cuál está mal y corrígelo ahí.
- No se relaja ni se borra una prueba para que pase un cambio que rompe un invariante.

## Verificar
Comandos: `docs/handoff.md`, línea "Verificación".
