# Producto — Clarita al Rescate

Qué es el producto, para quién y dónde termina. Es la fuente del alcance: reemplaza al PRD. Cómo decidir ante una duda: [`PRINCIPLES.md`](PRINCIPLES.md). Lo que ningún cambio puede romper: [`INVARIANTS.md`](INVARIANTS.md). Cómo se ve: [`DESIGN.md`](DESIGN.md). Qué dice: [`brand.md`](brand.md).

## En una frase
Una foto basta para ayudar a un perrito a volver a casa: quien ve un perro en la calle lo publica en segundos y la app lo cruza con los perros perdidos cerca.

## Problema
En Cochabamba los avisos de perros perdidos viven en grupos de Facebook y cadenas de WhatsApp. Se pierden en el scroll, no se cruzan con los avistamientos de la calle y nadie puede preguntar "¿alguien vio a este perro?" con una foto.

## Para quién
| Persona | Qué quiere | Qué le debemos |
|---|---|---|
| **Avistador:** ve un perro suelto | Ayudar en segundos | Publicar en menos de 30 s, sin cuenta |
| **Dueño:** perdió a su perro | Alcance y señales confiables | Candidatos cerca, aviso cuando aparezca uno, control de quién ve su número |
| **Quien lo resguarda:** voluntario o refugio | Encontrar a la familia | Publicar "En refugio" y recibir contactos verificados |

Si dos necesidades chocan, gana la seguridad del perro y del dueño; después, la rapidez del avistador.

## Alcance del MVP
El MVP está completo cuando un dueño puede publicar, enterarse de un avistamiento parecido, verificar, contactar y cerrar como reunido, y un desconocido puede ver el aviso desde un enlace de WhatsApp.

1. Publicar un avistamiento, sin cuenta y sin señal.
2. Publicar un perdido, con cuenta.
3. Ver avisos cerca, en lista y en mapa, y el detalle de cada uno.
4. Candidatos para un perdido y "¿Es él?".
5. Buscar con foto. La fecha de entrada la decide el CTO ([ADR-0008](adr/0008-evaluacion-con-fotos-de-usuarios.md)).
6. Solicitud de contacto con pregunta de verificación.
7. Mis avisos: editar, cerrar y marcar reunido.
8. Alertas por candidato y por zona.
9. Denunciar, ocultar y poner topes de uso.
10. Enlace público por aviso con vista previa, y póster con QR.
11. Términos, privacidad y borrado de cuenta desde la app.

Detalle por issue: [`backlog.md`](backlog.md). Orden: [`mvp-prioritization.md`](mvp-prioritization.md). Pantallas: [`ux-flows.md`](ux-flows.md).

## Lo que no es
| No hacemos | Por qué |
|---|---|
| Adopciones | Otro problema y otro público |
| Donaciones, pagos o recompensas dentro de la app | Abre la puerta a la estafa del rescate |
| Chat propio | WhatsApp ya lo resuelve; se revisa después del MVP |
| Decidir solos que dos perros son el mismo | La foto falla demasiado; decide la persona |
| Red social: seguidores, me gusta, ranking | Distrae de reunir perros |
| Otras ciudades | Sin densidad de avisos la app no sirve: primero Cochabamba |
| Rastrear perros de la calle en tiempo real | Ayudaría a quien quiere dañarlos |

"No hacemos" se cambia con la regla de abajo, no agregando una pantalla.

## Vocabulario fijo
| Término | Significado | No usar |
|---|---|---|
| Aviso | Cualquier publicación | post, reporte |
| Avistamiento | Aviso de un perro visto en la calle | hallazgo |
| Perdido · Avistado · En refugio · Comunitario · Reunido | Los cinco estados que ve la persona | otros estados |
| Zona aproximada | Lo único que se muestra del lugar | ubicación exacta, dirección |
| Solicitud de contacto | El paso previo a compartir el WhatsApp | mensaje, chat |
| Denunciar | Avisar de un abuso | reportar |
| Muy parecido · Parecido | Las dos palabras para la similitud | porcentajes, "coincidencia exacta" |

## Cómo sabemos que funciona
- **Norte:** reencuentros declarados por mes.
- **Señales tempranas:** perdidos con al menos un "Es él" en 72 h · mediana para publicar un avistamiento (meta: menos de 30 s) · avistamientos por semana en la zona piloto · solicitudes de contacto aceptadas.
- **Salud:** fotos rechazadas · denuncias por cada 100 avisos · sesiones sin cierre inesperado (meta: 99,5 %).

Definición exacta de cada una: [`metricas.md`](metricas.md). Tiempo dentro de la app, visitas o avisos publicados no son metas: se pueden subir sin reunir a nadie.

## Supuestos sin validar
1. Los modelos preentrenados ordenan bien a criollos de calle. Lo medido hasta hoy es con sets públicos: solo con la foto acierta 0,48 en el top 10; con lugar y fecha, sin foto, 0,86 ([informe](ml/benchmark-preliminar.md)).
2. La gente publica avistamientos si le cuesta menos de 30 s y no pide registro.
3. Los dueños aceptan la fricción de verificar a cambio de seguridad.
4. Refugios y grupos locales siembran al menos 150 avisos antes de abrir.

## Riesgos
Arranque en frío · abuso (spam, estafas, uso del mapa para dañar perros) · candidatos poco útiles · límites de los planes gratuitos · normativa boliviana de datos personales, sin revisión legal.

## Cómo cambia este documento
Lo decide el CTO; un agente propone, no decide.

| Cambio | Qué hace falta |
|---|---|
| Alcance, "Lo que no es", métricas, un principio o un invariante | Aprobación del CTO, un ADR en [`adr/`](adr/) con motivo y forma de revertir, y el documento actualizado **en el mismo PR** que el código |
| Color, tipografía, forma o componente | `DESIGN.md` primero, código después, mismo PR. Una nueva dirección visual es decisión del CTO |
| Texto de la app | `brand.md` y `textos.ts` en el mismo PR |
| Una duda que ningún documento resuelve | Se pregunta al CTO y la respuesta queda escrita |

Si el código y un documento se contradicen, es un error: se corrige uno de los dos en ese PR, no se deja anotado.
