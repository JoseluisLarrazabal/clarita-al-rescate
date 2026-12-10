# Marca — Clarita al Rescate

## Esencia
- **Nombre:** Clarita al Rescate. "Clarita" = claridad y luz; también nombre cariñoso, cercano.
- **Promesa:** una foto basta para ayudar a un perrito a volver a casa.
- **Personalidad:** cálida, confiable, urgente sin alarmismo, local (Cochabamba).
- **No es:** infantil, lastimera, de culpa, de "caridad".

## Voz
- Tuteo boliviano, frases cortas, verbos de acción.
- Esperanza concreta: "Toby fue visto a 1,2 km hace 20 min", no "¡No pierdas la esperanza!".
- Sin culpa al dueño. Sin dramatizar el estado del perro.
- La tecnología se explica en humano: "La app sugiere, tú decides."
- Seguridad sin miedo: "Nunca pagues por adelantado para recuperar a tu perrito."

## Jerarquía visual (reglas)
1. La foto del perro manda en tarjetas y detalle.
2. Estado siempre con color + icono + texto: **Perdido · Avistado · En refugio · Reunido** (+ Comunitario). Distinguibles también por luminosidad.
3. Segundo nivel: distancia y "hace X". Tercero: barrio.
4. Una acción primaria por pantalla, abajo, en la zona del pulgar.
5. AA mínimo; targets ≥ 44 pt; legible a pleno sol.

## Bake-off visual (M1-01)
Dos direcciones generadas con un brief común; la decisión es del CTO.
Brief y fuentes: [`design/bakeoff/`](design/bakeoff/). Canvases privados en claude.ai (dueño: CTO).

- **A — "Luz de tarde sobre el valle"** (taste-skill + high-end): verde eucalipto #1E5B50 dominante sobre blanco verdoso #EFF2EE, acento sol #F2B544; Gabarito + Figtree; radios generosos (pill, 20 px), sombras tintadas. Estados: Perdido ají #8F1D2C · En refugio cielo #3A6EA5 · Avistado sol #F2B544 · Reunido hoja #D4EDDC. Fuerte: cálido, premium, local. Débil: el CTA y "Reunido" comparten familia verde; menos legible a pleno sol.
- **B — "Señalética cívica"** (impeccable): fondo acera #F2F5F6, tinta asfalto #11181C, CTA único azul #0B57D0; Barlow Condensed + Atkinson Hyperlegible; bordes de 2 px, sin sombras. Estados: Perdido #9B1C14 · Reunido #2E9E4F · En refugio #62BFDB · Avistado #FFD500, ordenados por luminosidad. Fuerte: legibilidad en la calle, accesibilidad, estados inequívocos. Débil: más frío/institucional, menos "cariño".
- **Decisión del CTO (2026-12-09):** propuesta **A**, a iterar con `impeccable` (crítica/auditoría) + `design-taste-frontend` (refinamiento). Puntos a resolver en la iteración: separar CTA de "Reunido", legibilidad a pleno sol, calidad de ilustraciones de perro.

### Resultado de la iteración (A v2, 2026-12-10)
Crítica `impeccable` + refinamiento `design-taste-frontend`. Fuentes: [`design/A-v2/`](design/A-v2/) (incluye `CRITIQUE.md` y `RATIONALE.md`).
- CTA = única píldora sólida eucalipto; Reunido pasa a lima claro con aro, nunca botón.
- Mínimo 14 px; controles con aro de 2 px (≥ 3,7:1) para leer a pleno sol.
- 5.º estado "Comunitario"; estados distinguibles en grises.
- Detalle: "Solicitar contacto", "Zona aproximada", aviso anti-estafa.
- 5 ilustraciones de perros criollos en 3 tamaños.

Design system final: [`DESIGN.md`](DESIGN.md).
