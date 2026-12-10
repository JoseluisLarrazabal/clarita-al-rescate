# Guion — Entrevistas de descubrimiento (CLA-31 · M0-14)

Para qué: validar los supuestos 2, 3 y 4 del PRD antes de construir el núcleo (M2). Las hace el CTO o un voluntario; el agente no puede entrevistar.
Muestra: 5 dueños que perdieron un perro (ideal: 3 lo recuperaron, 2 no) · 2 refugios o rescatistas · 2 admins de grupos de Facebook/WhatsApp de perros perdidos de Cochabamba.
Formato: 30 min, presencial o videollamada, grabación solo con permiso. Notas en la plantilla del final.

## Reglas para entrevistar
- Preguntar por **lo que pasó**, no por opiniones del futuro. "¿Qué hiciste?" vale más que "¿usarías…?".
- No mostrar la app ni los diseños hasta el final (si se muestran).
- No vender. Si la persona pregunta "¿y eso existe?", se responde al final.
- Silencio de 3 segundos antes de la siguiente pregunta: la mejor información sale ahí.
- No guardar nombre completo ni teléfono en las notas: código `D1…D5`, `R1…R2`, `A1…A2`.

## Dueños (D)
1. Cuéntame la última vez que se perdió tu perro. ¿Qué pasó desde que te diste cuenta?
2. ¿Qué fue lo primero que hiciste? ¿Y en las primeras 24 horas?
3. ¿Dónde publicaste? ¿Qué foto usaste y por qué esa?
4. ¿Te llegaron avisos de "lo vi"? ¿Cuántos eran útiles? ¿Cuántos eran falsos o estafas?
5. ¿Alguien te pidió plata o algo raro? ¿Cómo te diste cuenta?
6. Si alguien te escribe "creo que lo vi", ¿qué le preguntas para saber que es cierto? *(valida la pregunta de verificación, supuesto 3)*
7. ¿Darías tu WhatsApp a un desconocido que dice tener a tu perro? ¿Qué te haría confiar?
8. ¿Cómo terminó? Si lo encontraste: ¿qué funcionó? Si no: ¿qué faltó?
9. ¿Alguna vez viste un perro suelto que parecía perdido? ¿Qué hiciste? *(supuesto 2: avistador)*

## Refugios y rescatistas (R)
1. ¿Cuántos perros reciben por mes? ¿Cuántos parecen tener dueño?
2. ¿Cómo intentan hoy encontrar al dueño? ¿Cuánto tiempo les toma?
3. ¿Qué fotos sacan al recibir un perro? ¿Dónde las guardan?
4. ¿Qué datos nunca publicarían de un perro o de una persona?
5. ¿Nos ayudarían con fotos para el set de evaluación? *(cierra con el kit de CLA-24)*
6. ¿Publicarían sus perros en una app si les ahorrara tiempo? ¿Qué tendría que tener sí o sí? *(supuesto 4: siembra)*

## Admins de grupos (A)
1. ¿Cuántos avisos de perros perdidos o encontrados ven por semana?
2. ¿Qué porcentaje termina en reencuentro, a su ojo?
3. ¿Qué problemas ven: duplicados, estafas, avisos viejos, fotos malas?
4. ¿Cómo detectan una estafa?
5. ¿Compartirían un link a una ficha del perro en vez de la foto suelta? ¿Qué tendría que mostrar ese link? *(valida la web pública por aviso, ADR-0004)*
6. ¿Qué les haría desconfiar de una app nueva?

## Al final (todos, opcional)
Mostrar 2 pantallas del diseño A v2 ("Vi un perrito" y "¿Es él?"). Preguntar solo: "¿Qué harías acá?" y anotar dónde dudan.

## Plantilla de notas (una por entrevista)
```
Código: D1   Fecha:   Medio:   Duración:
Historia (5 líneas):
Citas textuales (3 máx.):
Dolor principal:
Qué hacen hoy (herramientas, grupos):
Estafas / abuso:
Verificación: ¿qué preguntarían?
Supuesto 2 (avistar sin registro)   ✓ / ✗ / ? :
Supuesto 3 (verificación aceptable) ✓ / ✗ / ? :
Supuesto 4 (siembra por refugios)   ✓ / ✗ / ? :
Sorpresa (lo que no esperábamos):
```

## Síntesis
Al terminar las 9, se escribe `docs/research/entrevistas-m0.md`: patrones (≥ 3 personas), citas, supuestos confirmados o caídos, y **cambios concretos al backlog** (issue de Linear afectado y qué cambia). Sin datos personales: solo códigos.
