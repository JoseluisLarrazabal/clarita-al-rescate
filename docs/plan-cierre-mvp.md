# Plan — Cierre del MVP (lo que falta de M2, M3 y M4)

Escrito por el agente el 2026-12-30 bajo el objetivo del CTO: "termina el sistema, no pares si no me necesitas". Las decisiones de aquí se pueden cambiar sin costo grande, salvo las marcadas **CTO**. Alcance: [`PRODUCT.md`](PRODUCT.md); límites: [`INVARIANTS.md`](INVARIANTS.md). La app hasta la fila 5: [`plan-app-m2.md`](plan-app-m2.md).

## Orden (un PR por fila)
| # | PR | Issues | Depende de |
|---|---|---|---|
| 1 | "Perdí a mi perrito" | M2-04 | — |
| 2 | Base: confianza (`trust_v1`) | M3-05, M3-07, M3-08, M3-12 (borrado) | — |
| 3 | App: Mis avisos, editar, cerrar, reunido | M2-16, M2-17 | 1 |
| 4 | Base: alertas (`alerts_v1`) y función `notify` | M3-01 a M3-04 (servidor) | 2 |
| 5 | App: coincidencias, "¿Es él?" y contacto | M2-13, M2-15, M3-11 | 3 |
| 6 | App: denunciar, borrar cuenta, alertas y zona | M3-01, M3-03, M3-04, M3-07, M3-12 | 2, 4, 5 |
| 7 | Enlace público `share`, póster, landing y legales | M4-01 a M4-04, M3-12 | 2 |
| 8 | Buscar con foto: servidor y pantalla | M2-12 | 2 · mostrarla la decide el **CTO** |
| 9 | Mapa y build propio de Android | M2-11, M4-07 | 5 |
| 10 | Respaldo cifrado, revisión de seguridad | M0-16, M3-13 | 1 a 9 |

La base (2, 4, 7) y la app (3, 5) avanzan en paralelo, cada una en su worktree. El stack local lo usa un solo trabajo a la vez.

## Decisiones de `trust_v1`
- **Topes por cuenta:** 5 solicitudes de contacto por hora y 10 denuncias por hora, con el mismo mecanismo que el tope de avisos. Códigos propios para que la app los distinga. Por IP y dispositivo no: Postgres no los ve con garantías; las sesiones anónimas en masa las frena el CAPTCHA (**CTO**, en la nube).
- **Ocultar solo:** al llegar a 3 denuncias de cuentas distintas y sin suspender sobre un aviso, se oculta. Quien modera lo restaura, y un aviso restaurado ya no se vuelve a ocultar solo: las denuncias nuevas lo suben en la cola. Si cambia su texto o su raza, o suma fotos, pierde esa marca: cubre solo lo revisado.
- **Aviso oculto:** su autor lo ve marcado, pero no lo edita, ni cambia fotos, ni lo borra, ni responde solicitudes.
- **Foto de un aviso oculto:** la derivada queda hasta que alguien modere (se necesita para decidir y para restaurar). Si se confirma el retiro, se borra, y 90 días después se purgan el aviso y sus denuncias. Cambia lo escrito en `plan-storage-v1.md`.
- **Borrar un aviso con solicitudes o denuncias** lo quita de la vista de todos, también de su autor, pero la fila queda 90 días como prueba para la otra persona, con el texto que vio al pedir contacto. Sus fotos se borran ya, salvo las citadas en una denuncia. Sin ellas, se borra de verdad.
- **Borrar la cuenta** borra usuario, perfil, avisos, fotos, solicitudes, zona y dispositivos. Quedan solo las copias dentro de denuncias, 90 días. Vale también para una sesión anónima, y aunque haya denuncias o solicitudes: el derecho de borrado pesa más que la prueba.
- **Moderar** se hace desde el editor SQL con funciones del esquema `private`; sin pantalla en el MVP. Suspender no tiene fecha; al levantar vuelve solo lo que ocultó la suspensión, nunca lo retirado.

## Decisiones de `alerts_v1`
- **Una tabla `notifications`** es a la vez la bandeja de la app y la cola de envío. Guarda tipo, aviso y cantidad; nunca el mensaje de una solicitud ni un WhatsApp.
- **Cuatro tipos:** candidato para un perdido, solicitud recibida, solicitud aceptada, aviso nuevo en la zona. Textos: [`brand.md`](brand.md).
- **Candidatos:** los de un mismo perdido se juntan 10 minutos en una sola alerta. Los de contacto salen al minuto.
- **Zona:** una por persona, con cuenta. Se revisa cuando el aviso ya es público, con distancia entre zonas aproximadas y el tope diario de la persona. El centro se guarda redondeado a 3 decimales: casi siempre es la casa de alguien.
- **Envío:** pg_cron llama a la función `notify` solo si hay algo pendiente, igual que `process-photo`. Expo dice qué dispositivo ya no existe y se borra.
- **Dispositivo:** un token pertenece a la última cuenta que lo registró; al cerrar sesión se borra.

## Decisiones de la web pública
- La función `share` responde `/a/{id}` con HTML y vista previa. Un aviso que no se puede ver responde lo mismo exista o no; el reunido muestra "volvió a casa".
- Póster y landing sin servicio nuevo. Los legales se escriben como borrador: **no hay revisión legal** y lo dicen.

## Necesita al CTO (nada de esto frena las filas 1 a 9)
1. Cupo libre en Supabase para restaurar el proyecto, y después CAPTCHA y SMTP.
2. Hosting del servicio de visión (Cloud Run pide cuenta con tarjeta).
3. Cuentas de Expo/EAS y Firebase (FCM) para push en Android, Sentry y PostHog.
4. Dominio, y a qué correo escribe la gente (legales, denuncias, borrar la cuenta desde la web).
5. Si "Buscar con foto" entra en la beta (ADR-0008).
6. Revisión legal de términos y privacidad.
7. Beta, alianzas, siembra y entrevistas: trabajo de campo.

## Verificación por PR
La de [`plan-app-m2.md`](plan-app-m2.md), más: pgTAP para cada regla nueva con un caso a cada lado del límite, y la fila de `INVARIANTS.md` que pase de "por construir" a su prueba.
