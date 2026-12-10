# Propuesta B: "Señalética cívica"
**Idea central.** La app se ve y se lee como señalética urbana: bordes duros de 2 px, insignias con forma de letrero, sin sombras ni degradados. Pensada para leerse en la calle a pleno sol. El amarillo del isotipo es "la luz" de Clarita.

**Paleta (hex, rol, contraste del texto sobre ese fondo)**
- #F2F5F6 Acera, fondo de app (tinta #11181C: ~16:1)
- #FFFFFF Papel, superficie de tarjetas y barra (tinta: ~18:1)
- #11181C Asfalto, tinta y bordes fuertes
- #46525B Pizarra, texto secundario (sobre blanco ~7.6:1, sobre fondo ~7:1)
- #0B57D0 Señal, único CTA primario (texto blanco ~6.9:1)
- #9B1C14 Perdido (blanco ~9:1, luminosidad ~0.08)
- #2E9E4F Reunido (tinta ~5.3:1, ~0.26)
- #62BFDB En refugio (tinta ~8.6:1, ~0.45)
- #FFD500 Avistado (tinta ~14:1, ~0.70)
- Líneas inactivas #CBD3D8 (decorativas, nunca texto).

**Tipografías.** Barlow Condensed 700 (títulos, estados, botones: referencia a rotulación vial) y Atkinson Hyperlegible 400/700 (datos y texto, diseñada para baja visión).

**Escala.** 36 nombre, 28 título de pantalla, 20 sección/estado/nombre en tarjeta, 16 datos y botones, 14 zona y ayudas. Mínimo 14 px.

**Radios.** 8 tarjetas y botones, 6 fotos, 4 insignias. Borde de 2 px.

**Jerarquía.** 1) foto (88 a 96 px en tarjeta, a todo ancho en detalle); 2) insignia de estado + nombre; 3) distancia y "hace X" en negrita 16; 4) barrio en gris 14. Un CTA azul por pantalla, en la barra inferior (zona del pulgar). Los secundarios van con contorno de tinta.

**Estados.** Cada uno lleva color + icono + texto: Perdido (triángulo de alerta, rojo oscuro, texto blanco), Avistado (ojo, amarillo), En refugio (casa, celeste), Reunido (check en círculo, verde). Luminosidad de oscuro a claro: Perdido, Reunido, En refugio, Avistado. Distinguibles en escala de grises.

**No verificado.** Contrastes calculados a mano; no se abrió navegador ni se midió el render. Los desbordes se revisaron sumando alturas en el markup.
