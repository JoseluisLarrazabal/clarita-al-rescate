# Brief compartido — bake-off visual "Clarita al Rescate"

## Producto
App móvil (Expo, iOS+Android) para reunir perros de la calle con sus dueños. Piloto: Cochabamba, Bolivia. Español boliviano, tuteo.
Tres acciones núcleo: (1) "Vi un perrito" — foto + ubicación de un perro en la calle en < 30 s; (2) "Perdí a mi perrito" — aviso con fotos, señas, último lugar; (3) "Buscar con foto" — sube foto y la app sugiere perros parecidos cercanos; un humano confirma "¿Es él?".

## Personalidad de marca
Cálida, confiable, urgente sin alarmismo, local. Nombre: "Clarita al Rescate" (Clarita = claridad, luz; también nombre cariñoso). Voz: frases cortas, cero culpa, esperanzadora. Ej: "¿Viste un perrito? Ayúdalo a volver a casa." / "Toby fue visto a 1,2 km hace 20 min".

## Reglas de jerarquía visual (obligatorias)
- La foto del perro manda en cada tarjeta y detalle.
- Estado SIEMPRE con color + icono + texto (nunca solo color): Perdido · Avistado · En refugio · Reunido. Los 4 deben distinguirse también en luminosidad (daltonismo).
- Segundo nivel: distancia y "hace X". Tercer nivel: zona/barrio.
- Un solo CTA primario por pantalla, en zona del pulgar (abajo).
- Contraste AA (4.5:1 texto, 3:1 texto ≥24px). Targets ≥ 44px.

## Anti-patterns (prohibido)
Claymorphism o estética infantil; gradiente morado; naranja+azul SaaS genérico; emoji como iconos; crema + serif + óxido; navy/negro con ámbar neón; acento en barra izquierda de tarjetas; eyebrows en mayúsculas espaciadas; Bricolage Grotesque; barra de estado falsa del teléfono; testimonios o cifras inventadas.

## Pantallas a entregar (artboards 390×844, fijos, app real, no web)
1. `Main.dc.html` — Inicio: saludo corto, mapa/zona con pines de estado + lista de avisos cercanos (tarjetas con foto, estado, nombre o "Sin nombre", distancia, hace X), barra inferior con acción primaria "Vi un perrito" y accesos a Buscar con foto / Perdí a mi perrito.
2. `Avistar.dc.html` — Publicar avistamiento: foto tomada (recortada), ubicación detectada (barrio en Cochabamba, ej. "Av. América y Pando, Cala Cala") editable, 3 grupos de chips de 1 tap (tamaño, color, ¿collar?), CTA "Publicar avistamiento".
3. `Coincidencias.dc.html` — Resultados de búsqueda por foto: foto subida arriba pequeña, lista top-k de candidatos con % de parecido expresado en palabras ("Muy parecido", "Parecido"), distancia y hace X, botones "Es él" / "No es". Aviso honesto: "La app sugiere, tú decides".
4. `Detalle.dc.html` — Aviso de perro perdido: galería, nombre (ej. "Toby"), estado Perdido, señas, última vez visto (zona aproximada, nunca dirección exacta), CTA "Contactar por WhatsApp", secundario "Compartir aviso", "Reportar".
5. `Marca.dc.html` — Brand board 1200×900 fijo: logotipo/isotipo (SVG inline propio), paleta con nombres y hex + roles (primario, superficie, tinta, 4 estados), tipografía (familias Google Fonts, escala de 4–5 tamaños), insignias de estado, botón primario/secundario, tarjeta de aviso, principios de voz (3 líneas).

Fotos de perros: no hay imágenes remotas. Usar ilustraciones SVG inline simples de perros (siluetas/formas planas con distinto pelaje) sobre fondos tintados, o `data-picture-slot` con etiqueta corta "Foto del perro". Iconos: SVG inline de trazo (estilo Lucide), nunca emoji.

Datos de ejemplo realistas (Cochabamba): barrios Cala Cala, Queru Queru, Sarco, Tiquipaya, Temporal, El Prado. Nombres: Toby, Canela, Negrita, Firulais, Luna. Sin teléfonos reales.

## Formato de entrega (canvas de diseño, OBLIGATORIO)
Escribir archivos en `<ROOT>/project/`:
- `project/canvas.json`: `{"v":3,"createdOnFiles":{"v":1,"at":"<ISO now>"},"title":"<título>","launch":{"view":"canvas"},"pages":[],"boards":{"Main.dc.html":{"x":0,"y":0,"w":390,"h":844,"title":"Inicio"}, ...},"order":[...],"notes":{},"designSystems":[]}`. 80 px entre frames en fila (x = 0, 470, 940, 1410 para los 4 teléfonos; Marca en fila 2: x 0, y 964, w 1200, h 900).
- Un `.dc.html` por artboard con este esqueleto EXACTO:
```html
<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>Inicio</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=...&display=swap">
<style>
body{margin:0}
a{color:#...}a:hover{color:#...}
</style>
</helmet>
<div style="width: 390px; height: 844px; box-sizing: border-box; overflow: hidden; font-family: ...; ...">
 ... markup ...
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":390,"height":844}}'>
class Component extends DCLogic {
renderVals() {
return {};
}
}
</script>
</body>
</html>
```
Reglas que fallan en silencio:
- La línea `<script src="./support.js"></script>` exacta. Cerrar cada elemento no-void, citar cada atributo.
- Estilos INLINE (`style="..."`); `<helmet><style>` solo para body y colores de `a`. Fuentes: solo `<link>` de Google Fonts css2 dentro de `<helmet>`.
- `{{hole}}` solo lookup con punto a valores de `renderVals()`, nunca expresiones. Si no necesitas datos dinámicos, escribe el copy literal en el markup (preferido).
- Repeticiones: `<sc-for list="{{items}}" as="item" hint-placeholder-count="3">…{{item.x}}…</sc-for>`; condicionales `<sc-if value="{{cond}}" hint-placeholder-val="{{ true }}">`.
- Nada de innerHTML, appendChild, imports, red (salvo Google Fonts), iframes, emoji, keydown global.
- Accesible como dibujado: `<button>`, `<a href>`, `<input>`+`<label>` reales; `aria-label` en botones solo-icono; SVG decorativo `aria-hidden="true"`.
- Raíz FIJA al tamaño del frame; contenido no debe desbordar (si sobra, recorta copy, no tamaños de letra bajo 13px).
- Layout con flex/grid + gap.
- Markup ~12.000 caracteres por pantalla máx.
Al terminar: pasada de ajuste leyendo tu propio markup (alturas sumadas vs 844 px); corrige desbordes. No abras navegador.
