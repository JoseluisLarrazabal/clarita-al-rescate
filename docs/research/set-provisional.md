# Set provisional de internet (apoyo a CLA-24, CLA-25 y CLA-27)

- Fecha: 2026-12-10. Pedido por el CTO ("¿puedes bajar tú un set de internet?").
- **No reemplaza al set de Cochabamba.** Sirve para construir el protocolo y tener un primer número. El gate M0 (ADR-0003) se decide con el set propio, salvo que el CTO cambie el criterio.

## Qué se bajó
Fuente: https://www.lirmm.fr/YT-BB-Dog_Sibetan/ · Licencia según la página: CC BY 4.0 (exige atribución).

| Set | Contenido | Parecido con nuestro caso |
|---|---|---|
| **Sibetan** v1 | 59 perros, 1.755 recortes, 223 pasadas ante cámaras trampa en un pueblo de Indonesia (una semana de 2019). 39 perros tienen ≥ 2 pasadas | Alto: perros sueltos, criollos, de día y de noche, baja resolución |
| **YT-BB-Dog** v1 | 2.723 perros, 27.036 recortes de videos de YouTube (train 2.000 / test 723) | Bajo: cada perro sale de un mismo video, con la misma luz y fondo. Útil como distractores |

SHA-256: `Sibetan.zip` df974f837086ebfb25c439f8464c5102e3fb610f4e81b0f1a85a571852a7c2f9 · `YT-BB-dog.zip` 3744a00078210329aae3d8709fa82a8620766144178457396fe6b6fa94dd3fe4

## Dónde está
`~/datasets/clarita-proxy/` en la máquina del CTO, fuera del repo. Las imágenes no se suben al repo.

## Formato
- Sibetan: `Sibetan/<pasada>/*.jpg`. `gt_sibetan.json` agrupa pasadas por perro (`{"perro": [pasadas]}`); `gt_sibetan_no_mono_cluster.json` deja solo los 39 perros con ≥ 2 pasadas.
- YT-BB-Dog: `YT-BB-Dog/{train,test}/<perro>/*.jpg`.

## Cómo usarlo
- Consulta y galería de Sibetan salen siempre de **pasadas distintas**; comparar cuadros de la misma pasada infla el Recall.
- YT-BB-Dog test entra como distractores en la galería.

## Límites
- Con 39 perros evaluables, cada perro pesa ~2,6 puntos: el Recall tiene un margen de error grande.
- Las cámaras son fijas: el fondo repetido puede ayudar al modelo y dar un número optimista.
- Ya vienen recortados: no sirven para medir el detector (CLA-26).
- No cumplen los criterios de CLA-24 (150 perros, consentimiento, metadatos), así que el validador no aplica.

## Atribución
Ribeiro Neto et al., "Background-invariant re-identification of dogs from camera-trap videos in non-controlled environments", Ecological Informatics, 2025, https://doi.org/10.1016/j.ecoinf.2025.103547 · Real et al., "YouTube-BoundingBoxes", CVPR 2017.

## Revertir
Borrar `~/datasets/clarita-proxy/`.

## Sets para completar CLA-27 (búsqueda del 2026-12-10)
CLA-27 compara con y sin recorte (exige fotos completas) y con y sin score híbrido (exige lugar, fecha o atributos). Sibetan no trae ninguna de las dos cosas.

| Set | Qué aporta | Licencia | Estado |
|---|---|---|---|
| **Tulum, México** (Lyons et al., PLOS ONE 2022, doi 10.1371/journal.pone.0276880; datos en doi 10.7302/yncp-6w10) | 376 fotos completas de celular, 150 perros callejeros. CSV con número de perro, fecha, hora, GPS, sexo, color y tamaño. 41 perros reaparecen en ≥ 2 días. Permite medir recorte e híbrido | **CC BY-NC 4.0** (no comercial) | Descargado en `~/datasets/clarita-proxy/tulum/` |
| **Multi-pose (MPDD)** (He, 2023, doi 10.17632/v5j6m8dzhv.1) | 1.657 fotos de 192 perros según la página (191 en los nombres de archivo), varias poses. Ya recortadas, casi todos de raza, misma sesión: solo distractores | CC BY 4.0 | Descargado en `~/datasets/clarita-proxy/mpdd/`. SHA-256 de `MPDD.zip` verificado: 6c800c1b4aa67629544dec7444dee85bc57781abde1ae1d077ea9ef1804284cd |
| DogFaceNet | Solo caras alineadas | Sin verificar | Descartado: no se parece a fotos de calle |
| PetFace | Solo caras; acceso por formulario | Sin verificar | Descartado por lo mismo |
| Pet911 (arXiv 2603.02270) | Avisos reales de perdidos y encontrados | No publicado | Descartado: los autores no liberan los datos |

Ambos se bajaron con un navegador (Playwright) a pedido del CTO, sin captcha ni registro; los clientes sin navegador reciben 403.

**Licencia de Tulum:** CC BY-NC permite usarlo para evaluar en un proyecto sin fines de lucro, con atribución. No se entrena con él ningún modelo que vaya a la app, y si Clarita pasa a ser comercial se deja de usar.

Trampas de Tulum: pocos reencuentros; identidades asignadas a ojo usando color, sexo y tamaño, así que esos atributos coinciden por construcción; casi ningún perro sale de su zona, así que la distancia ayuda más que en la vida real. Cómo se controla: [`../plan-benchmark-preliminar.md`](../plan-benchmark-preliminar.md), fase 2.
