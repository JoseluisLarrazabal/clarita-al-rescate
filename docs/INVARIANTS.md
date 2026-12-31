# Invariantes — Clarita al Rescate

Lo que ningún cambio puede romper, dónde se cumple y qué prueba lo cuida. Un PR que rompe uno no se mergea, aunque el CI esté verde. Cambiar uno sigue la regla de [`PRODUCT.md`](PRODUCT.md#cómo-cambia-este-documento).

En "Lo cuida": un archivo es una prueba que falla si se rompe; **revisión** es que ninguna prueba lo detecta y hay que mirarlo en el PR; **por construir** es que la función todavía no existe y nace con esta regla.

## Seguridad del perro
| # | Invariante | Dónde se cumple | Lo cuida |
|---|---|---|---|
| S1 | La ubicación exacta la lee solo el autor. Lo público es el centro de una celda (a menos de 300 m; comunitario, de 700 m) | `reports.public_location`, `search_reports`, `get_report` | `schema_v1.test.sql`, `rls_v1.test.sql` |
| S2 | Buscar, ordenar, medir distancia y cruzar avisos usa solo la zona pública: la exacta tampoco se deduce por comparación | `search_reports`, `match_reports` | `rls_v1.test.sql`, `pipeline_v1.test.sql`, `app_v1.test.sql` |
| S3 | Un avistamiento o un comunitario se publica 30 min después, al cerrar su tanda de 15. Nadie acorta ese plazo desde la app | trigger `reports_before_write`, `private.is_public` | `schema_v1.test.sql`, `rls_v1.test.sql` |
| S4 | Toda fecha pública va redondeada a 15 min, y la foto se procesa recién cuando el aviso es público | `private.bin15`, `claim_photos` | `rls_v1.test.sql`, `pipeline_v1.test.sql` |
| S5 | Ninguna alerta ni enlace público adelanta un avistamiento antes de S3 | — | por construir |

## Seguridad de las personas
| # | Invariante | Dónde se cumple | Lo cuida |
|---|---|---|---|
| P1 | El WhatsApp nunca es público. Lo recibe solo quien pidió contacto, fue aceptado, mientras el aviso siga activo y ninguna de las dos cuentas esté suspendida | `contact_whatsapp` | `rls_v1.test.sql`, `trust_v1.test.sql` |
| P2 | Si el aviso tiene pregunta de verificación, no hay solicitud sin respuesta | `private.can_request_contact` | `rls_v1.test.sql` |
| P3 | Cada quien lee y edita solo lo suyo. `anon` no toca ninguna tabla: ejecuta `search_reports` y `get_report`, y nada más | RLS y permisos por columna | `rls_v1.test.sql`, `schema_v1.test.sql` |
| P4 | Ninguna foto sale con EXIF ni GPS: se quita en el teléfono y otra vez en el servidor | `lib/photo.ts`, servicio de visión | `photo.test.mjs`, `test_embed.py` |
| P5 | La foto original es privada y se borra después de procesarla; la pública tiene nombre al azar | `process-photo`, buckets | `handler.test.ts`, `storage_v1.test.sql` |
| P6 | El aviso anti-estafa se ve al pedir, responder y aceptar un contacto | `AntiScam` en `useContact.tsx` (pedir) y `Requests.tsx` (responder y la hoja de aceptar) | `contact.test.mjs` (lee el código; en pantalla, revisión) |
| P7 | Una denuncia sobrevive 90 días aunque el denunciado borre su cuenta o su aviso | trigger de `flags`, `private.purge_expired` | `schema_v1.test.sql`, `trust_v1.test.sql` |
| P8 | Nada que identifique a una persona, un perro, un lugar o un aviso sale a analítica ni a registros de errores. Lista en [`metricas.md`](metricas.md) | — | por construir |
| P9 | Con 3 denuncias de cuentas distintas y sin suspender un aviso se oculta; uno que moderación restauró ya no se oculta solo mientras no cambie su texto, su raza ni sume fotos. Oculto, su autor lo lee pero no lo edita, borra, cambia fotos ni responde | trigger de `flags`, políticas RLS, `respond_contact_request` | `trust_v1.test.sql`, `concurrency.sh` |
| P10 | Borrar un aviso con solicitudes o denuncias no destruye la prueba: sale de la vista de todos, la fila queda 90 días y el texto visto al pedir contacto queda guardado. Sus fotos se borran salvo las citadas en una denuncia. **Borrar la cuenta sí se lleva esa prueba**: quedan solo las copias de denuncias | triggers de `reports` y `contact_requests` | `trust_v1.test.sql`, `concurrency.sh` |
| P11 | Borrar la cuenta borra todo lo de la persona, aunque haya denuncias o solicitudes sobre sus avisos; quedan solo las copias dentro de denuncias. Quien pidió contacto pierde su solicitud. Una cuenta suspendida no puede | `delete_account` y cascadas | `trust_v1.test.sql` |
| P12 | Moderar es solo del dueño de la base: la app no ve la cola ni restaura, retira o suspende. Lo retirado no vuelve al levantar una suspensión, y se purga 90 días después del retiro | esquema `private` | `trust_v1.test.sql` |

## Comportamiento del producto
| # | Invariante | Dónde se cumple | Lo cuida |
|---|---|---|---|
| C1 | Se publica un avistamiento sin cuenta. Perdido, en refugio, comunitario, contactar, denunciar y guardar un WhatsApp piden cuenta | políticas RLS, `publish_report` | `rls_v1.test.sql`, `app_v1.test.sql` |
| C2 | La app nunca confirma sola que dos perros son el mismo: decide el autor del perdido, y puede deshacerlo | `decide_match` | `app_v1.test.sql` |
| C3 | La similitud se dice con dos palabras. El puntaje no sale de la base | `report_matches`, `private.similarity` | `rls_v1.test.sql`; en pantalla, revisión |
| C4 | Publicar nunca espera al modelo de visión. Sin perro en la foto se avisa, no se bloquea | cola de fotos, `process-photo` | `handler.test.ts`; en pantalla, revisión |
| C5 | Un aviso cargado sin señal no se pierde ni se publica dos veces al reintentar | `lib/outbox.ts`, `client_ref` | `outbox.test.mjs`, `app_v1.test.sql` |
| C6 | Mirar no crea sesión, y la zona buscada no viaja junto con la identidad | `reader` en `lib/supabase.ts` | `supabase.test.mjs` |
| C7 | "Reunido" es final | trigger de `reports` | `app_v1.test.sql` |
| C8 | Los cinco estados son Perdido, Avistado, En refugio, Comunitario y Reunido, siempre con color, icono y palabra | `tokens.ts`, `StatusBadge` | `design.test.js`; el uso, revisión |
| C9 | Todo color, radio, espacio y tamaño de texto sale de los tokens, y los tokens son los de [`DESIGN.md`](DESIGN.md) | `tokens.ts`, tema de NativeWind | `design.test.js`, `tokens.test.ts`, `tailwind.test.js` |
| C10 | La dirección pública de un aviso es `/a/{id}` y no cambia: ya circula en WhatsApp | ruta `a/[id]` | revisión |
| C11 | Por cuenta y hora: 10 avisos, 5 solicitudes de contacto, 10 denuncias. Borrar un aviso no devuelve cupo; borrar la cuenta sí | `private.quota` | `rls_v1.test.sql`, `trust_v1.test.sql`, `concurrency.sh` |

## Operación
| # | Invariante | Dónde se cumple | Lo cuida |
|---|---|---|---|
| O1 | Ningún gasto recurrente sin decisión del CTO | [ADR-0007](adr/0007-solo-free-tiers.md) | revisión |
| O2 | El repo es público: ni secretos, ni fotos de usuarios, ni respaldos | `.gitignore`, revisión de cada PR | revisión |
| O3 | El identificador de la app es `app.claritaalrescate`. No se puede cambiar después de publicar | `app.json` | `design.test.js` |
| O4 | Las sesiones anónimas siguen apagadas en la nube hasta tener CAPTCHA | panel de Supabase | revisión |
| O5 | La confirmación de correo queda activa: sin ella se puede tomar el correo de otra persona | `config.jsonc`; en la nube, el panel | revisión |
| O6 | Una migración ya aplicada en la nube no se edita: se agrega otra | `supabase/migrations` | revisión |

## Al agregar algo
- Función nueva con datos: dice qué invariantes toca en la descripción del PR.
- Invariante nuevo: nace con su prueba. Si no se puede probar, dice "revisión" y por qué.
- Lo marcado **por construir** cambia a su prueba real en el PR que construye la función.
