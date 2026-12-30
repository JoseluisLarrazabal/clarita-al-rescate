# Principios — Clarita al Rescate

Para decidir cuando nadie dejó escrita la respuesta. Van en orden: si dos chocan, gana el de arriba. Cada uno sale de una decisión ya tomada; cambiarlos sigue la regla de [`PRODUCT.md`](PRODUCT.md#cómo-cambia-este-documento).

## 1. Primero, no hacer daño
Un mapa de perros callejeros sirve también a quien los envenena o los roba, y un dueño desesperado es presa fácil de una estafa. Ninguna función vale exponer a un perro o a una persona.
- **Sí:** zona aproximada, avistamientos con retraso, WhatsApp solo a quien el dueño acepta.
- **No:** "mostrar la hora exacta ayuda a encontrarlo antes".
- **Pregunta:** ¿qué haría con esto alguien con mala intención y diez cuentas?
- Origen: [ADR-0006](adr/0006-privacidad-y-abuso.md).

## 2. La app sugiere, la persona decide
La similitud ordena una lista; no afirma nada. Un candidato mal ubicado se tolera; un "es tu perro" falso, no.
- **Sí:** "Muy parecido", comparar las fotos lado a lado, deshacer un "No es".
- **No:** porcentajes, coincidencias automáticas, esconder candidatos por puntaje bajo.
- Origen: [ADR-0003](adr/0003-vision-embeddings.md).

## 3. Ayudar no pide registro
Quien ve un perro tiene segundos y ningún motivo para crear una cuenta. La cuenta se pide solo cuando protege a alguien: publicar un perdido, contactar, denunciar.
- **Sí:** foto, lugar y publicar; lo demás es opcional.
- **No:** un campo obligatorio más "para tener mejores datos".
- **Pregunta:** ¿esto suma segundos al avistador? Si suma, tiene que ser opcional o ir después de publicar.

## 4. Funciona en la calle
Poca señal, sol de frente, una mano libre, un teléfono modesto. Lo que la persona cargó no se pierde porque falló la red.
- **Sí:** guardar y enviar después, texto de 14 o más, botón principal en la zona del pulgar.
- **No:** una pantalla en blanco mientras carga, publicar esperando al modelo de visión.

## 5. Decir la verdad, también cuando no conviene
Cada texto promete lo que el sistema cumple. Si algo no se sabe, se dice.
- **Sí:** "Se verá en unos 45 minutos", "Se subirá cuando abras la app con señal", "reencuentros declarados".
- **No:** "Te avisamos" sin notificaciones activas, cifras o testimonios inventados.

## 6. Cálida, sin lástima ni culpa
Le hablamos a alguien asustado como lo haría un vecino que sabe ayudar. Sin dramatizar al perro, sin culpar al dueño, sin alarmismo.
- **Sí:** "Vieron a un perrito parecido a Toby a 1,2 km".
- **No:** "¡No pierdas la esperanza!", contadores de urgencia.
- Origen: [`brand.md`](brand.md).

## 7. Sirve a todos o no está terminado
Letra al 200 %, lector de pantalla, daltonismo y sol fuerte son condiciones normales de uso, no casos raros.
- **Sí:** estado con color, icono y palabra; un botón por cada gesto.
- **No:** "la accesibilidad la vemos antes de lanzar".
- Origen: [`accesibilidad.md`](accesibilidad.md).

## 8. Pedir y guardar lo mínimo
El dato que no se guarda no se filtra. Se pide en el momento en que hace falta y se explica para qué.
- **Sí:** borrar la foto original al procesarla; medir sin identificar a nadie.
- **No:** guardar algo "por si sirve después", mandar datos de un aviso a un tercero.
- Origen: [`metricas.md`](metricas.md).

## 9. Lo más chico que lo resuelve
Una persona y agentes, presupuesto cero. Cada pieza nueva se mantiene para siempre.
- **Sí:** lo que ya dan Postgres, la plataforma o el repo.
- **No:** un servicio, una dependencia o una opción que nadie pidió.
- Origen: [ADR-0007](adr/0007-solo-free-tiers.md).

## Antes de agregar algo
1. ¿Acerca a un perro a su casa? Si no, no entra.
2. ¿Está en el alcance de [`PRODUCT.md`](PRODUCT.md)? Si no, lo decide el CTO.
3. ¿Rompe algo de [`INVARIANTS.md`](INVARIANTS.md)? Entonces no se hace así.
4. ¿Qué principio paga el costo? Si paga uno de arriba para favorecer a uno de abajo, se busca otra forma.
