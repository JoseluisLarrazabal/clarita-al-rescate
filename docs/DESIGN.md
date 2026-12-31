# Design System: Clarita al Rescate

Versión 1 · 2026-12-10 · Base: propuesta A v2 "Luz de tarde sobre el valle" (decisión del CTO, ver [`brand.md`](brand.md)). Fuentes del diseño: [`design/bakeoff/A/`](design/bakeoff/A/) (v1) y canvas A en claude.ai (v2, privado del CTO).
Contrastes calculados con la fórmula WCAG 2.x (luminancia relativa), no a ojo. Sin medición en dispositivo todavía.

## 1. Atmósfera
Una app de calle, cálida y adulta, como la luz de las cinco de la tarde en el valle de Cochabamba: verde eucalipto profundo, paredes de cal, un solo destello de sol. La foto del perro es siempre el protagonista; todo lo demás es tinta, espacio y un único botón que importa.
- **Densidad 5 — "app diaria equilibrada":** listas escaneables, aire suficiente para usarse caminando.
- **Variación 6 — "asimetría contenida":** foto a la izquierda y peso visual desigual en tarjetas; pantallas predecibles para usar con una mano.
- **Movimiento 2 — "estático y sereno":** la app se usa con urgencia y mala señal; nada se mueve sin razón.

## 2. Color y roles
Neutros de una sola familia verde-gris fría (nunca crema, nunca gris cálido mezclado).

| Token | Nombre | Hex | Rol | Contraste verificado |
|---|---|---|---|---|
| `color.bg` | Cal | #EFF2EE | Fondo de app | tinta 14,24:1 |
| `color.surface` | Pared | #FBFCFA | Tarjetas, barras, hojas | tinta 15,62:1 |
| `color.ink` | Tinta de monte | #16241F | Texto principal (nunca #000) | — |
| `color.ink-2` | Tinta 2 | #3B4B45 | Texto secundario, metadatos | 8,17:1 sobre Cal |
| `color.line` | Línea | #6F8078 | Aro de controles e inputs (2 px) | 3,70:1 sobre Cal (≥ 3:1 no-texto) |
| `color.primary` | Eucalipto | #1E5B50 | ÚNICO relleno de CTA primario, foco | blanco encima 7,87:1 |
| `color.primary-pressed` | Eucalipto presionado | #1C544A | Eucalipto oscurecido 8 %, solo al presionar | blanco encima > 7,87:1 |
| `color.on-primary` | Blanco | #FFFFFF | Texto sobre primario | — |
| `color.selected` | Eucalipto claro | #CFE5DC | Fondo de chip/tarjeta seleccionada (siempre con aro + check) | — |
| `color.accent` | Sol de tarde | #F2B544 | Único acento: isotipo y estado Avistado | tinta encima 8,78:1 |

### Estados (color + icono + texto, siempre los tres)
Ordenados por luminosidad relativa (L) para distinguirse en escala de grises; razón entre vecinos 1,49–1,88.

| Token | Estado | Relleno | Texto | Aro | Icono | L | Contraste |
|---|---|---|---|---|---|---|---|
| `status.lost` | Perdido | #8F1D2C | #FFFFFF | #8F1D2C | alerta | 0,069 | 8,82:1 |
| `status.shelter` | En refugio | #3C76B8 | #FFFFFF | #234F85 | casa | 0,174 | 4,69:1 |
| `status.community` | Comunitario | #A38BCB | #16241F | #5B4584 | personas | 0,306 | 5,45:1 |
| `status.sighted` | Avistado | #F2B544 | #16241F | #8A5B00 | ojo | 0,523 | 8,78:1 |
| `status.reunited` | Reunido | #D9F0B0 | #22380A | #4F7A17 | check | 0,802 | 10,40:1 |

**Regla CTA ≠ Reunido:** el CTA es la única píldora sólida oscura de la pantalla; Reunido es lima claro, etiqueta de radio 8, nunca botón. Tres canales distintos: forma, matiz y luminosidad.

## 3. Tipografía
- **Display:** Gabarito 700/800 — titulares, nombre del perro, texto de CTA. Tracking levemente cerrado, jerarquía por peso.
- **Texto y datos:** Figtree 500–700 — cuerpo, metadatos, botones secundarios, chips.
- **Sin mono:** la densidad no lo exige; números en Figtree con cifras tabulares.
- **Escala (px):** `size.name` 36 nombre en detalle · `size.greeting` 28 saludo/título · `size.title` 24 título de pantalla · `size.card` 18 nombre en tarjeta · `size.body` 16 cuerpo y botones · `size.meta` 14 metadatos (**mínimo absoluto 14**). Tamaño dinámico del sistema respetado hasta 200 %.
- **Prohibido:** Inter, serif genéricos, texto < 14 px, mayúsculas espaciadas como "eyebrow".

## 4. Forma, espacio y elevación
- **Radios:** `radius.badge` 8 · `radius.photo` 14 · `radius.card` 20 · `radius.bar` 28 · `radius.pill` 999 (acciones y chips).
- **Espaciado (escala 4):** `space.1` 4 · `space.2` 8 · `space.3` 12 · `space.4` 16 · `space.5` 20 · `space.6` 24. Margen lateral de pantalla 20.
- **Elevación:** sombras difusas tintadas en eucalipto (nunca grises ni glow), solo en barra inferior, hojas y tarjetas que flotan sobre el mapa.
- **Bordes:** controles con aro de 2 px `color.line`; tarjetas sin borde (se separan por superficie y sombra).

## 5. Componentes
- **Botón primario:** píldora 56 px de alto, relleno Eucalipto, texto Gabarito 16 blanco. Uno por pantalla, en la barra del pulgar. Presionado: escala 0,98 + oscurecer 8 %. Cargando: texto se mantiene + indicador lineal dentro, nunca spinner circular solo.
- **Botón secundario:** píldora con aro 2 px Tinta, fondo transparente. **Terciario:** texto Eucalipto subrayado al presionar.
- **Chip (1 tap):** píldora 48 px, aro `color.line`; seleccionado = `color.selected` + aro primario 2 px + check.
- **Insignia de estado:** 28 px, radio 8, relleno + aro + icono + texto del estado.
- **Tarjeta de aviso:** foto 84 px a la izquierda (radio 14) más pesada que el texto · nombre Gabarito 18 + insignia · "1,2 km · hace 2 h" Figtree 16/600 en Tinta 2 · barrio 14 (pendiente: la búsqueda no devuelve barrio). Toda la tarjeta es tocable (≥ 48 px). En "Mis avisos" es la misma tarjeta: sin distancia ("Visto hace X") y con una frase de la situación del aviso en 14.
- **Pin de mapa:** 48 px, color e icono del estado, aro claro; ubicación siempre aproximada.
- **Input:** etiqueta arriba, aro 2 px, ayuda debajo, error debajo en Perdido con icono. Sin labels flotantes.
- **Hoja inferior (sheet):** radio 28 arriba, tirador visible, cierra con gesto y con botón.
- **Carga:** skeletons con la forma exacta de la tarjeta. "Buscando perritos parecidos…" en procesamiento de foto.
- **Vacíos:** ilustración plana de perro + una frase + una acción (copys en [`ux-flows.md`](ux-flows.md)).
- **Ilustraciones de perro:** SVG planos, 5 pelajes criollos (dorado, negro con cejas canela, canela, manchado, marrón), 3 tamaños. Decorativas = `aria-hidden`.
- **Iconos:** set de trazo (Lucide vía iconify), 24 px, trazo 2. Nunca emoji.

## 6. Layout
- Pantalla móvil de una columna; contenido dentro de márgenes de 20 px; barra inferior fija con el CTA en la zona del pulgar.
- Jerarquía fija: foto → nombre + estado → distancia/tiempo → barrio.
- Sin superposiciones de texto sobre fotos (salvo insignia de estado anclada en esquina con su propio fondo).
- Web pública (`/a/{id}`): misma jerarquía, una columna hasta 560 px de ancho, CTA "Abrir en la app".

## 7. Movimiento
- Transiciones de pantalla nativas de la plataforma. Micro-feedback de 120–200 ms con easing de salida; resorte suave (stiffness 100, damping 20) solo en hojas y en "Es él".
- Animar solo `transform` y `opacity`. Respetar "reducir movimiento" del sistema.
- Sin bucles perpetuos (batería, distracción en la calle). Desviación consciente del skill base.

## 8. Accesibilidad (no negociable)
AA en todo texto · 3:1 en bordes de controles · targets ≥ 48 (mínimo de Android; iOS pide 44) · estados distinguibles sin color · VoiceOver/TalkBack con roles y labels reales · tamaño dinámico · nada depende de gestos sin alternativa.

## 9. Anti-patrones (prohibido)
Emoji · Inter · serif genéricos · #000000 · glow o sombras neón · degradados morados o texto con degradado · claymorphism o estética infantil · naranja + azul SaaS genérico · crema + serif + óxido · barra de acento a la izquierda en tarjetas · eyebrows en mayúsculas espaciadas · 3 tarjetas iguales en fila · porcentajes crudos de similitud ("87 %") en vez de palabras · cifras o testimonios inventados · nombres genéricos ("John Doe") · copys de IA ("Eleva", "Sin fisuras") · "desliza para ver más" · barra de estado falsa en mocks · teléfono o dirección exacta visibles.

## 10. Tokens para código
Se implementan en `packages/shared/src/tokens.ts` (se importan como `@clarita/shared/tokens`) con estos nombres exactos y se consumen desde el tema NativeWind (`apps/mobile/tailwind.config.js`), que reemplaza las escalas de Tailwind: `text-xs` o `bg-gray-500` no existen. El contraste se comprueba en `tokens.test.ts`. Este documento es la fuente; el código no inventa valores. `apps/mobile/design.test.js` compara colores, estados, radios, espacios y tamaños de letra de aquí con los tokens: si uno cambia sin el otro, el CI falla.

## 11. Componentes en código
Viven en `apps/mobile/components/`. Se usa el que existe antes de crear otro; una variante nueva se agrega primero en la sección 5.

| Para | Componente |
|---|---|
| Acción: primaria, secundaria, terciaria | `Button` |
| Acción solo con icono (exige nombre para lector de pantalla) | `IconButton` |
| Elegir con un toque | `Chip` |
| Escribir un dato | `Input` |
| Estado del aviso | `StatusBadge` |
| Aviso en una lista, y su carga | `ReportCard` |
| Fotos | `Gallery`, `RetryImage` |
| Hoja inferior, y confirmar algo que se pierde | `Sheet`, `ConfirmSheet` |
| Elegir zona o filtros | `ZoneSheet`, `FilterSheet` |
| Vacío o error de pantalla completa | `EmptyState`, `ReportNotFound` |
| Aviso dentro de una pantalla con contenido | `Notice` |
| Confirmación breve | `Toast` |
| Aviso pendiente de enviar | `OutboxCard` |

## 12. Cómo cambia
Este documento primero, tokens y componentes después, en el mismo PR. Una nueva dirección visual (paleta, tipografías, forma del botón primario, los cinco estados) es decisión del CTO: [`PRODUCT.md`](PRODUCT.md#cómo-cambia-este-documento).
