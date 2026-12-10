# Propuesta A v2 "Luz de tarde sobre el valle" (iterada)
Dials: variance 6, motion 2, density 5. Contrastes: WCAG (L lineal), no a ojo. Superficies: Cal #EFF2EE, Pared #FBFCFA.
Paleta (hex, rol, contraste): Eucalipto #1E5B50 primario, blanco encima 7,87:1 | Cal #EFF2EE fondo, tinta 14,24:1 | Pared #FBFCFA tarjetas, tinta 15,62:1 | Tinta #16241F texto | Tinta 2 #3B4B45 secundario, 8,17:1 sobre Cal | Línea #6F8078 bordes de control, 3,70:1 sobre Cal, 4,05:1 sobre Pared | Sol #F2B544 acento, tinta encima 8,78:1.
Estados (color + icono + texto, etiqueta radio 8, aro 2 px; L = luminancia relativa; grises por L creciente):
- Perdido #8F1D2C, alerta, blanco 8,82:1, L 0,069 | En refugio #3C76B8, casa, blanco 4,69:1, L 0,174 | Comunitario #A38BCB, personas, tinta 5,45:1, L 0,306
- Avistado #F2B544, ojo, tinta 8,78:1, L 0,523 | Reunido #D9F0B0, check, #22380A 10,40:1, L 0,802
- Razón entre vecinos por L: 1,88 / 1,59 / 1,61 / 1,49. Aros: #8F1D2C, #234F85, #5B4584, #8A5B00, #4F7A17 (todos ≥ 4,9:1 sobre Pared) dan el borde 3:1 que el relleno claro no da.
Tipografía: Gabarito 800/700 (titulares, nombres, CTA) + Figtree 500-700 (datos, botones). Escala: 36 / 28 / 24 / 18 / 16 / 14 (mínimo 14, sin 13).
Radios: 8 etiquetas de estado, 14 fotos, 20 tarjetas, 28 barras, 999 acciones. Espacio: 4, 8, 12, 16, 20, 24. Sombras tintadas en verde.
Decisión CTA vs Reunido: el CTA queda sólido eucalipto, píldora de 56 px, único relleno oscuro de la pantalla. Reunido sale de la familia verde-azulada (a lima claro #D9F0B0 con aro #4F7A17), nunca es píldora (etiqueta radio 8) y nunca es botón. Selección de chip = fondo #CFE5DC + aro primario 2 px + check, no relleno sólido. Tres canales distintos: forma, matiz y luminosidad. Descarté CTA en ámbar porque obligaba a mover Avistado y perdía el "sol" como identidad del estado.
Cambios vs v1 y por qué:
- Secundario y chips: aro 2 px (3,7 a 4,1:1) en vez de relleno gris (1,1 a 1,2:1); legible a pleno sol.
- 13 px a 14 px y un solo gris de texto (ink-2); el terciario #5A6963 sale.
- 5.º estado Comunitario; insignias 28 px con aro; pines 44 px.
- Perros: 5 variantes (dorado, negro con cejas canela, canela de oreja corta, manchado, marrón), 3 tamaños, cuerpo y collar; SVG aria-hidden o role="img" con label.
- Detalle: "Solicitar contacto" (el dueño acepta, luego se comparte su WhatsApp), "Zona aproximada", aviso "Nunca pagues por adelantado".
- Avistar: input con label y nota de zona aproximada. Coincidencias: tarjeta elegible (radiogroup), "No es" por tarjeta, único CTA "Es él" en la barra del pulgar; "Muy parecido / Parecido" en palabras; "La app sugiere, tú decides".
- Marca: paleta, estados, escala, componentes y sección Tokens (color.*, status.*, radius.*, space.*, type.*).
Pendiente: markup 7,9 a 14,3 KB (Main 13,2; Coincidencias 12,6; Marca 14,3), sin render ni medición real de fuentes.
