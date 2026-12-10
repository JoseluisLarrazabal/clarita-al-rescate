# Crítica y auditoría de A v1 (impeccable: critique + audit, 5 pantallas)
Método: lectura del markup + contraste WCAG calculado (L = 0,2126R+0,7152G+0,0722B lineal; ratio = (L1+0,05)/(L2+0,05)). Sin navegador.

## P0 (bloquean)
1. CTA y "Reunido" comparten verde: CTA #1E5B50 sólido y Reunido #D4EDDC con aro #2F7D55 y check. Mismo tono, mismo icono de check en "Es él" y en el estado. Chips seleccionados también usan #1E5B50 sólido: tres significados (acción, éxito, selección) en un verde.
2. Detalle: CTA "Contactar por WhatsApp" expone el canal directo; contradice F5 (el dueño acepta primero, luego se comparte el WhatsApp). Falta copy anti-estafa.
3. Texto de datos bajo el mínimo: zona/etiquetas a 13 px en Main, Avistar, Coincidencias, Detalle y Marca. Requisito del CTO: 14 px mínimo en datos.
4. Controles sin borde perceptible: chips sin seleccionar #E3EBE6 sobre #EFF2EE = 1,08:1; botones secundarios #DDE9E3 sobre barra #FBFCFA = 1,21:1 (mínimo 3:1 para componentes UI). A pleno sol desaparecen.
5. Main supera el tope: 14,1 KB de markup (límite ~12 KB).

## P1
6. Terciario #5A6963 (5,1:1 sobre Cal) y 3 grises de texto distintos: ruido sin función. Un solo ink-2.
7. Insignias: Avistado #F2B544 contra tarjeta #FBFCFA = 1,78:1 y Reunido 1,2:1; el borde de la forma no existe sin aro. Estados poco rotundos.
8. Falta el 5.º estado Comunitario (brand.md lo lista).
9. Perros: una sola plantilla (cabeza + 2 orejas colgantes), solo cambia el color; sin cuerpo, sin tamaños ni variedad de orejas, sin collar. Poco creíbles.
10. Avistar: ubicación es un div con botón lápiz, no un input con label; no dice que se publica solo la zona aproximada.
11. Coincidencias: 3 CTA "Es él" iguales en peso + uno lleno dentro de la lista, lejos del pulgar. El "Parecido" es una píldora gris que parece un estado más.
12. Detalle: sin copy anti-estafa; "Reportar" sin target definido (sin fondo ni borde).

## P2
13. "Perdí a mi perrito" usa el icono de alerta del estado Perdido: iconos de estado reutilizados en acciones.
14. Pin del mapa 36 px dentro de wrapper 44: el aro de Reunido (box-shadow inset) no se distingue sobre el mapa claro.
15. Marca sin tokens semánticos; paleta sin contrastes calculados; escala con 13 px.
16. Detalle: puntos de galería blancos sobre foto clara (contraste insuficiente).

## Lo que se conserva
Eucalipto + sol de tarde, Gabarito + Figtree, foto como elemento dominante, barra inferior con pulgar, sombras tintadas en verde, tuteo y voz.
