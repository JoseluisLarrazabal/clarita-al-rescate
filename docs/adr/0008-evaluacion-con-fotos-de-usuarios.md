# ADR-0008 — Las fotos de evaluación salen del uso de la app

- Estado: aceptado · 2026-12-23 · decisión del CTO
- Contexto: CLA-24 pedía reunir antes del lanzamiento un set de Cochabamba (≥ 150 perros, ≥ 2 fotos cada uno) con refugios y voluntarios. El gate M0 (CLA-28) lo esperaba para decidir el modelo.
- Decisión: no hay recolección de campo previa. La evaluación se hará con las fotos que suban los usuarios.

## Consecuencias
- El piloto sale **sin saber cuánto acierta la foto en Cochabamba**. Lo medido hasta hoy es con sets públicos: Recall@10 de 0,48 solo con la foto en Tulum (23 perros) y 0,86 solo con lugar y fecha ([`../ml/benchmark-preliminar.md`](../ml/benchmark-preliminar.md)).
- Por eso lugar y fecha siguen pesando en el orden, y una coincidencia es siempre una propuesta que confirma una persona.
- El gate M0 pasa a decidirse durante el piloto, no antes.
- **Sesgo:** "¿Es él?" solo juzga pares que el sistema ya propuso. Sirve para medir cuántas propuestas aciertan, no cuántos perros se escaparon. Para lo segundo hay que preguntar, al marcar "reunido", si el aviso que ayudó salió de la app.
- **Permiso:** usar las fotos para evaluar tiene que figurar en los términos y la política de privacidad (M3-12). Hasta entonces no se arma ningún set con ellas.
- Las fotos de usuarios no van al repo, que es público.

## Pendiente de decidir por el CTO
- Con cuántas coincidencias confirmadas se decide el gate. Propuesta: 50.
- Si "Buscar con foto" (CLA-52) entra en la beta sin ese dato. Propuesta: sí, después del resto de M2 y presentada como "parecidos".

## No cubierto
Las entrevistas (CLA-31) son otra tarea: las fotos de usuarios no las reemplazan.

## Revertir
El kit de recolección sigue en [`../research/kit-set-evaluacion.md`](../research/kit-set-evaluacion.md).
