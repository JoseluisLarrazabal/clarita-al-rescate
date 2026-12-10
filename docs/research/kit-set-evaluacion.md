# Kit — Set de evaluación de fotos (CLA-24 · M0-07)

Para qué: medir si un modelo preentrenado reconoce al **mismo perro** en fotos distintas (gate M0, ADR-0003). Sin este set no hay decisión go/no-go.
Quién: el CTO y voluntarios en Cochabamba. El agente no puede recolectar fotos.

## Meta
| Qué | Mínimo |
|---|---|
| Perros distintos | 150 (ideal 200) |
| Fotos por perro | 2 o más, de **días o contextos distintos** (no ráfaga del mismo momento) |
| Fotos "de calle" | ≥ 40 % del total: celular, a distancia, de noche, de perfil, borrosas |
| Criollos | Mayoría. Es el caso difícil y el más común en Cochabamba |
| Perros parecidos entre sí | Buscarlos a propósito: varios negros medianos, varios marrones con pecho blanco |

## Fuentes
1. **Refugios y rescatistas** con perros identificados (nombre o código). Fotos de ingreso + fotos actuales = dos contextos.
2. **Grupos de Facebook/WhatsApp de perros perdidos**: casos con reencuentro donde el dueño compartió su foto y alguien compartió la foto de calle. Solo con permiso de quien publicó.
3. **Voluntarios**: un perro comunitario fotografiado en dos días distintos.

## Cómo fotografiar (para voluntarios)
- Celular normal, sin filtros, sin recortar.
- Día 1 y día 2 (o mañana y noche): mismo perro, distinto lugar, luz o ángulo.
- Incluir fotos "malas" a propósito: lejos, de costado, poca luz. Son las que llegan en la vida real.
- Nada de caras de personas reconocibles ni placas de autos si se puede evitar.
- Enviar en la calidad original (WhatsApp comprime y borra datos: mejor Google Drive o cable).

## Estructura de entrega
```
set-eval/
  perros.csv
  fotos/
    P0001_a.jpg
    P0001_b.jpg
    P0002_a.jpg
    ...
```
`perros.csv` (una fila por foto):

| columna | ejemplo | nota |
|---|---|---|
| `foto` | `P0001_a.jpg` | nombre del archivo |
| `perro_id` | `P0001` | mismo id = mismo perro. Lo asigna quien recolecta |
| `fuente` | `refugio` · `grupo` · `voluntario` | |
| `fecha` | `2026-12-12` | aproximada sirve |
| `zona` | `Sarco` | barrio o zona, **nunca dirección exacta** |
| `contexto` | `calle` · `refugio` · `casa` | |
| `condicion` | `noche;lejos` | lista con `;`: `noche`, `lejos`, `perfil`, `borrosa`, `parcial`, `buena` |
| `tamano` | `mediano` | `chico` · `mediano` · `grande` |
| `color` | `negro;blanco` | colores principales |
| `consentimiento` | `R01` | código del consentimiento firmado (ver abajo) |

Exportar el CSV desde Google Sheets (Archivo > Descargar > CSV): usa comas. Excel en español usa `;` y no sirve.

## Privacidad y consentimiento
- El set **no va al repo** (es público). Se guarda en una carpeta privada de Drive del CTO; al repo solo llegan métricas agregadas.
- Cada refugio o persona que aporta fotos da su consentimiento por escrito (texto de abajo). Se guarda un código, no el nombre, en el CSV.
- Si alguien pide retirar sus fotos, se borran y se recalculan métricas.

### Texto de consentimiento (refugio o persona)
> Autorizo a Clarita al Rescate a usar estas fotos de perros solo para probar y mejorar su sistema de búsqueda por similitud. Las fotos no se publicarán ni se compartirán con terceros. No se guardarán direcciones exactas ni datos personales míos. Puedo pedir que se borren en cualquier momento escribiendo a Clarita al Rescate.
> Nombre / organización: ____ · Fecha: ____ · Código: R__

## Control de calidad antes de entregar
- [ ] Cada `perro_id` tiene ≥ 2 fotos de contextos distintos.
- [ ] Ningún `perro_id` repetido para perros diferentes (revisión cruzada de 2 personas en los parecidos).
- [ ] ≥ 40 % de filas con `contexto=calle`.
- [ ] Sin direcciones exactas en `zona`.
- [ ] Cada fila tiene código de consentimiento.

## Validación automática
Antes de entregar, desde `services/vision`:
```
uv run python -m app.eval_set /ruta/a/set-eval
```
Revisa los criterios de CLA-24: ≥ 150 perros, ≥ 2 fotos por perro de fecha o contexto distintos, ≥ 40 % de calle, consentimiento y metadatos válidos, fotos sin fila o filas sin foto, y `zona` con pinta de dirección exacta. Sale con código 1 si hay errores. No revisa que un `perro_id` no se repita para perros distintos: eso es revisión humana.

## Siguiente paso tras la entrega
M0-08 (protocolo de evaluación) y M0-10 (benchmark) usan este set. Resultado en `docs/ml/benchmark-m0.md`.
