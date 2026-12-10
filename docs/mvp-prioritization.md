# Priorización MVP

Técnicas: **riesgo primero** (lo que puede matar el producto se valida antes de construir), **RICE** para ordenar épicas, **MoSCoW** por issue (label en Linear), **Kano** para separar básicos de deleitadores.

## Riesgo primero
| Riesgo | Cómo se ataca | Dónde |
|---|---|---|
| El matching no sirve con criollos de calle | Spike con eval realista + gate go/no-go | M0 |
| Arranque en frío (búsqueda vacía) | Alianzas y siembra de ≥150 avisos antes de abrir; compartir a WhatsApp como acción primaria | M0 (entrevistas), M4 |
| Abuso: spam, estafas, daño a perros | Ubicación aproximada + retraso, contacto verificado, rate limit, moderación | M3 |

## RICE por épica
Reach = usuarios por mes del piloto que la tocan (estimado) · Impact 0,25–3 · Confidence % · Effort = semanas-persona. Valores estimados, sin datos.

| Épica | R | I | C | E | RICE | Prioridad Linear |
|---|---|---|---|---|---|---|
| E0.2 Validación ML | 1000 | 3 | 50 % | 1,5 | 1000 | Urgent |
| E2.2 Publicar (avistar / perdido) | 1000 | 3 | 80 % | 1,5 | 1600 | Urgent |
| E4.1 Web pública + compartir | 900 | 2 | 80 % | 1 | 1440 | High |
| E2.3 Pipeline y matching | 1000 | 3 | 50 % | 1,5 | 1000 | Urgent |
| E2.4 Descubrir y buscar | 800 | 2 | 80 % | 1,5 | 853 | High |
| E3.3 Privacidad y seguridad | 1000 | 2 | 80 % | 1 | 1600 | High |
| E3.1 Alertas | 500 | 2 | 80 % | 1 | 800 | High |
| E2.5 Contacto y cierre | 400 | 3 | 80 % | 1 | 960 | High |
| E3.2 Moderación | 1000 | 1 | 80 % | 1 | 800 | Medium |
| E1.2 Design system | 1000 | 1 | 100 % | 1 | 1000 | High (habilitador) |
| E2.1 Identidad y cuenta | 1000 | 1 | 100 % | 0,5 | 2000 | High (habilitador) |
| E4.2 Observabilidad y release | — | — | — | — | habilitador | High |
| E4.3 Lanzamiento piloto | 1000 | 3 | 50 % | 1 | 1500 | Urgent |

Lectura: las habilitadoras (cuenta, design system, CI) se hacen igual; RICE ordena dentro de lo opcional y justifica que compartir/web pública y privacidad entren al MVP.

## MoSCoW
- **Must:** publicar avistamiento y perdido · pipeline + matching · buscar con foto · lista/mapa · detalle · "¿Es él?" · contacto verificado · reunido · push por match y zona · rate limit · ubicación aproximada + retraso · reportes y ocultamiento · link público con OG + póster · legales y borrado de cuenta · beta y siembra.
- **Should:** blur de caras/placas · bandeja de notificaciones · herramienta de moderación · estado comunitario · cuentas de refugio (post-MVP).
- **Could:** chat in-app · búsqueda por texto · gamificación de voluntarios · importador de grupos de Facebook.
- **Won't (MVP):** adopciones · multi-ciudad · donaciones/pagos · fine-tune propio · Next.js/SEO.

## Kano
- **Básicos (su falta enoja):** publicar rápido, ver cercanos, privacidad del teléfono, que funcione con mala señal.
- **Desempeño (más es mejor):** calidad de candidatos, rapidez de la alerta, alcance del link compartido.
- **Deleitadores:** póster listo para imprimir con QR, historia de reencuentro, "visto a 1,2 km hace 20 min".

## Corte del MVP
El MVP termina cuando un dueño puede publicar, recibir un push de un avistamiento parecido, verificar y contactar, y cerrar como reunido; y un desconocido puede ver el aviso desde un link de WhatsApp.
