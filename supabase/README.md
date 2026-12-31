# Supabase

Esquema, migraciones y config. Versión del CLI fijada en el `package.json` raíz (`pnpm exec supabase ...`). Requiere Docker.

## Desarrollo local

```
pnpm db:start   # levanta el stack local (puertos 553xx, para no chocar con otros proyectos)
pnpm db:reset   # recrea la BD y reaplica supabase/migrations
pnpm db:test    # pgTAP: supabase/tests/*.test.sql
pnpm db:types   # regenera packages/shared/src/database.types.ts desde la BD local
pnpm db:stop
```

`db:reset` carga `supabase/seed.sql`: 5 usuarios `usuarioN@example.com` (sin contraseña usable), 30 avisos ficticios en Cochabamba, 2 coincidencias y 2 solicitudes de contacto; sin fotos. WhatsApp ficticios `+5910000000N`.
Si `db:start` no encuentra la imagen `postgrest:vX`: `supabase link` guarda en `supabase/.temp/` las versiones de los servicios de la nube y el CLI las usa en local; una versión que no existe como imagen rompe el arranque. Borra `supabase/.temp/rest-version` (caché ignorada por git) y arranca de nuevo.
Sesiones anónimas: activas solo en local (`config.jsonc`); en la nube siguen apagadas hasta tener CAPTCHA (M3). Por eso **no se usa `supabase config push`**: subiría esa opción y los límites de desarrollo.
Studio: http://127.0.0.1:55323. Cambiar el esquema = nueva migración (`pnpm exec supabase migration new <nombre>`), luego `db:reset` y `db:types`.

## Lo que usa la app
Plan y porqués: [`../docs/plan-app-m2.md`](../docs/plan-app-m2.md). Tipos: `packages/shared/src/database.types.ts`.

| Llamada | Quién | Devuelve |
|---|---|---|
| `search_reports(center_lat, center_lng, radius_m, kinds?, max?, skip?, seen_since?)` | todos, sin sesión | avisos públicos |
| `get_report(id)` | todos, sin sesión | un aviso público |
| `publish_report(client_ref, kind, lat, lng, seen_at, photo_paths, …)` | con sesión (anónima: solo `sighted`) | id del aviso |
| `report_matches(report_id)` | autor del perdido | hasta 10 candidatos con `similarity` `high`/`medium`; tras un "No es", volver a llamar trae el siguiente |
| `decide_match(match_id, is_same?)` | autor del perdido | `true` si cambió algo; sin `is_same` deshace. `is_same: true` da `false` si el candidato ya no está visible: volver a pedir la lista |
| `respond_contact_request(request_id, accept)`, `contact_whatsapp(request_id)` | cuenta | ver `rls_v1` |
| `delete_account()` | con sesión, también anónima | nada; borra usuario y todo lo suyo |

```ts
// 1. Subir cada foto (JPEG sin EXIF) a originals/<uid>/<uuid>.jpg. Un reintento responde
//    KeyAlreadyExists: la foto ya está, seguir.
const path = `${session.user.id}/${randomUUID()}.jpg`
await supabase.storage.from('originals').upload(path, file, { contentType: 'image/jpeg' })

// 2. Publicar. clientRef (uuid) se crea al empezar el aviso y se guarda en la cola: repetir la
//    llamada devuelve el mismo id, sin duplicar ni gastar cupo.
const { data: id, error } = await supabase.rpc('publish_report', {
  client_ref: clientRef, kind: 'sighted', lat: -17.3938, lng: -66.157,
  seen_at: seenAt.toISOString(), photo_paths: [path], size: 'medium', colors: ['brown'], has_collar: true,
})

// Cerca, con filtro de fecha (compara con `seen_at` redondeada a 15 min).
await supabase.rpc('search_reports', { center_lat, center_lng, radius_m: 3000, seen_since: since.toISOString() })

// Mis avisos: tablas propias. Listar columnas de report_photos: `*` da 42501.
await supabase.from('reports').select(`id, kind, status, name, seen_at, closed_at, client_ref,
  report_attributes(size, sex, colors, has_collar),
  report_photos(id, position, public_path, process_status, bbox),
  contact_requests(id, message, answer, status, created_at)`)
// En contact_requests también se listan las columnas: `*` (o .insert().select() sin columnas) da 42501.
// Sin perro en la foto: process_status 'done' y bbox null. 'rejected': no se pudo usar.

// Borrar un aviso: quitar también de la cola el envío con su client_ref; un reintento pendiente
// volvería a publicarlo. Con solicitudes o denuncias responde [] (no es un error): el aviso sale de
// la vista de todos, sus fotos se borran y la fila queda 90 días. Oculto también responde [] y no se borra.
await supabase.from('reports').delete().eq('id', id)

// Aviso oculto: su autor lo lee con hidden_at puesto. Editarlo o borrarlo no cambia nada (0 filas),
// sus fotos y atributos tampoco (0 filas o 42501) y respond_contact_request da false.

// Borrar la cuenta. El token sigue vigente hasta 1 h: cerrar la sesión en el teléfono.
await supabase.rpc('delete_account')

await supabase.from('reports').update({ status: 'reunited' }).eq('id', id) // final
const matches = await supabase.rpc('report_matches', { report_id: id })
await supabase.rpc('decide_match', { match_id, is_same: false }) // "No es"
await supabase.rpc('decide_match', { match_id }) // deshacer: guardar el id, el rechazado ya no sale en report_matches
```

Errores (`error.code`; el mensaje no es para mostrar):

| Código | Qué pasó | Qué hace la app |
|---|---|---|
| `KR001` | 10 avisos o reaperturas en la última hora | guardar en la cola y reintentar más tarde |
| `KR002` | `lost`, `sheltered` o `community` sin cuenta | pedir cuenta |
| `KR003` | 0 o más de 5 fotos, o una ruta ajena, sin subir, repetida o ya usada | volver a subirlas con un nombre nuevo (la limpieza borra a las 24 h las no publicadas) |
| `KR004` | dato inválido: falta uno obligatorio, lat/lng fuera de rango, texto largo, más de 8 colores, pregunta en `sighted`, `seen_at` anterior a 2020 | corregir; no reintentar igual |
| `KR005` | un aviso `reunited` no cambia de estado | crear uno nuevo |
| `KR006` | 5 solicitudes de contacto en la última hora | decir que pruebe más tarde |
| `KR007` | 10 denuncias en la última hora | decir que pruebe más tarde |
| `KR008` | cuenta suspendida (mientras su token siga vigente) | cerrar la sesión |
| `22P02` | valor fuera de un enum o uuid mal formado | error de la app |
| `22023` | parámetro de búsqueda fuera de rango | error de la app |
| `0A000` | `colors` anidado (`[['tan'], ['white']]`) | error de la app |
| `23503` | el usuario ya no existe y su JWT sigue vigente | cerrar la sesión, crear una nueva y reintentar |
| `42501` | sin sesión, o tabla o columna no permitida | crear la sesión (anónima) antes de subir y publicar |

## Confianza, moderación y retención (`trust_v1`)
Decisiones: [`../docs/plan-cierre-mvp.md`](../docs/plan-cierre-mvp.md).

- **Topes por cuenta y hora:** 10 avisos o reaperturas, 5 solicitudes de contacto, 10 denuncias. Contador aparte (`private.quota`): borrar no devuelve cupo.
- **Ocultar solo:** 3 denuncias sin revisar, de cuentas distintas, que existan y no estén suspendidas. Un aviso que moderación ya restauró (`restored_at`) no se vuelve a ocultar solo: las denuncias nuevas quedan en la cola. La marca cubre solo lo revisado: cambiar nombre, descripción, pregunta o raza, o agregar fotos, la borra (lo haga quien lo haga).
- **Motivo** (`reports.hidden_reason`, lo lee el autor): `flags`, `moderation`, `suspension` o `removed`. Ocultar a mano: `update reports set hidden_at = now() where id = '<aviso>';` queda como `moderation`, también sobre algo ya oculto (salvo lo retirado).
- **Prueba:** al pedir contacto la base guarda el texto del aviso en la solicitud (la app no lo lee). Si quien pidió denuncia, la copia lo trae en `target_snapshot -> 'original'`. Borrar un aviso con pruebas borra sus fotos; solo se conservan las citadas en una denuncia.
- **Borrar la cuenta borra también las pruebas** (derecho de borrado): avisos y solicitudes, con su texto guardado, aunque haya denuncias. Quedan solo las copias dentro de `flags`.
- **Retención:** pg_cron (`retention`, 07:41 UTC) borra las denuncias de más de 90 días (salvo las sin revisar de un aviso que sigue oculto), los avisos borrados con pruebas hace más de 90 días y los retirados hace más de 90 días, con sus denuncias. Sus fotos las toma la limpieza de Storage.

Moderar, desde el editor SQL (la app no puede):

```sql
select * from private.moderation_queue;                -- lo denunciado sin revisar y lo oculto (no lo retirado ni lo de una suspensión)
select private.restore_report('<aviso>');              -- vuelve a verse (autor suspendido: sigue oculto); sobre uno visible, descarta las denuncias
select private.confirm_removal('<aviso>');             -- queda oculto y se borran sus fotos
select private.suspend_user('<usuario>');              -- sin fecha; oculta sus avisos y rechaza lo que pidió y sigue pendiente
select private.unsuspend_user('<usuario>');            -- vuelve solo lo que ocultó la suspensión
-- Denuncia de una solicitud de contacto ya atendida:
update flags set reviewed_at = now() where target_type = 'contact_request' and target_id = '<solicitud>';
-- Aviso que ya no existe (cuenta borrada): las funciones dan error. Para retirar las fotos citadas y cerrarlo:
update flags set reviewed_at = now(), target_snapshot = target_snapshot - 'photos' where target_type = 'report' and target_id = '<aviso>';
```

Las funciones dan error (`P0002`) si el aviso o el usuario no existe. Si la persona publica justo mientras se la suspende, ese aviso puede quedar visible: repetir `suspend_user` después.

El WhatsApp, responder y "¿Es él?" miran `banned_until` directamente, aunque la suspensión se haya puesto desde el panel; ocultar los avisos solo lo hace `suspend_user`.

**Qué no corta la suspensión.** `suspend_user` pone `auth.users.banned_until`: Auth ya no renueva la sesión ni deja entrar, pero el token que la persona tiene sigue valiendo hasta 1 h (`jwt_expiry`). En ese rato no puede publicar, reabrir, pedir contacto, denunciar ni borrar la cuenta (`KR008`), ni recibir un WhatsApp, ni responder sobre sus avisos (están ocultos). Sí puede leer lo suyo, editar su perfil y subir originales (privados, se borran solos). Una sesión anónima suspendida puede crear otra: eso lo frena el CAPTCHA.

## Cuenta por código de correo
En local: `enable_confirmations = true`, las cuatro plantillas de `config.jsonc` apuntan a `templates/codigo.html` (8 dígitos, sin enlace) y los correos se ven en http://127.0.0.1:55324. **La confirmación tiene que quedar activa:** sin ella `updateUser({ email })` vuelve permanente una sesión anónima con un correo que nadie verificó. Cambiar `config.jsonc` o una plantilla pide `db:stop` y `db:start`.

**En la nube se pone a mano en el panel** (Authentication). Pendiente: nada de esto está aplicado.

| Dónde | Qué poner |
|---|---|
| Sign In / Providers, Email | Email activado · **Confirm email: activado** · Email OTP Length: **8** (la app solo acepta 8) · Email OTP Expiration: **3600** · Secure email change: activado |
| Emails, plantillas de autenticación | **Confirm sign up**, **Magic link or OTP**, **Change email address** y **Reset password**: asunto `Tu código de Clarita al Rescate`, cuerpo de `templates/codigo.html`. La app no usa contraseñas, pero cualquiera puede llamar a `/recover` y eso reemplaza el código de entrada: el correo tiene que traer el nuevo, que entra igual |
| Emails, avisos de seguridad | Activar **Password changed** (asunto `Cambió la contraseña de tu cuenta`, cuerpo: "Alguien puso o cambió una contraseña en tu cuenta de Clarita al Rescate. La app no usa contraseñas: si no fuiste tú, avísanos.") y **Email address changed** (asunto `Cambió el correo de tu cuenta`, cuerpo: "El correo de tu cuenta de Clarita al Rescate cambió de {{ .OldEmail }} a {{ .Email }}. Si no fuiste tú, avísanos."). Sin enlaces. Falta definir a qué dirección escribe la gente |
| URL Configuration | **Site URL:** no dejar `http://localhost:3000`; poner el dominio público cuando exista (pendiente del CTO). Sin Redirect URLs: ningún correo lleva enlace |
| Emails, SMTP | **Pendiente del CTO.** El correo integrado solo envía a las direcciones del equipo del proyecto y muy pocos por hora: sin SMTP propio nadie más puede entrar. Desactivar el seguimiento de enlaces del proveedor. Si el panel no deja editar las plantillas sin SMTP, configurar primero el SMTP |
| Rate Limits | Intervalo mínimo entre correos a una misma dirección: **60 s** (es la espera que muestra la app) · correos por hora: según el plan del SMTP (con SMTP propio arranca en 30) · verificaciones: dejar el valor por defecto o menor; es lo único que frena probar códigos |
| Sign In / Providers | Anonymous sign-ins: **apagado** hasta tener CAPTCHA (M3) |

Comprobación después de ponerlo: pedir un código desde la app con una dirección de fuera del equipo, ver que el correo trae 8 números y ningún enlace, y que antes de escribirlo el usuario sigue sin `email_confirmed_at` (Authentication, Users).

## Pipeline de fotos (`process-photo`)
Plan: [`../docs/plan-pipeline-v1.md`](../docs/plan-pipeline-v1.md). pg_cron revisa cada minuto si hay fotos de avisos ya públicos y, solo entonces, llama a la función con pg_net; la función llama al servicio de visión y guarda con `complete_photo`. Cada hora la misma función (`?task=cleanup`) limpia Storage. No hay webhook.

```
cd supabase/functions/process-photo && deno test --allow-net --allow-env   # tests (Deno 2, servidores falsos)
bash supabase/scripts/concurrency.sh                                       # carreras, con la base local arriba
```
La prueba de punta a punta (cron → función → servicio de visión real → Storage) está en `scripts/e2e.ts`; los pasos, en su cabecera.

**Reintentos:** a los 0, 5, 20, 80 y 320 min. Las fallas generales (401, 403, 429, 503, sin conexión) no gastan intento y reintentan a los 15 min. A los 7 días una foto sin procesar pasa a `rejected` y se borra su original.

Sin los secretos de Vault los trabajos no llaman a nadie. Sin las variables de la función, responde 401 (sin su secreto) o 500 sin gastar intentos.

**En la nube hay que crear** (nombres; los valores nunca van al repo):

| Dónde | Nombre | Qué es |
|---|---|---|
| Secreto de la función | `PROCESS_PHOTO_SECRET` | Lo que el cron manda como `Authorization: Bearer`. Aleatorio, p. ej. `openssl rand -hex 32` |
| Secreto de la función | `VISION_URL` | URL base del servicio de visión, sin `/embed` |
| Secreto de la función | `VISION_SECRET` | El mismo que tiene el servicio de visión |
| Vault | `process_photo_url` | URL completa de la función (`…/functions/v1/process-photo`) |
| Vault | `process_photo_secret` | El mismo valor que `PROCESS_PHOTO_SECRET` |

`SUPABASE_URL` y la clave secreta las pone la plataforma. Los secretos de la función se cargan con `supabase secrets set --env-file <archivo fuera del repo>`; los de Vault, en el panel (Vault) o con `select vault.create_secret('<valor>', '<nombre>')` desde el editor SQL.

Orden de despliegue: `db push` → secretos de la función → `supabase functions deploy process-photo` (`config.jsonc` le pone `verify_jwt = false`: valida su propio secreto) → secretos de Vault al final, que es lo que enciende los trabajos.

**Nunca exponer el esquema `net`** (ni `vault` ni `cron`) en `api.schemas` ni en el panel: `pg_net` deja a `anon` leer `net.http_request_queue`, donde el secreto del cron pasa un instante.

Vigilancia, hasta tener alerta (M4-05), en el editor SQL:

```sql
-- Fotos de avisos públicos sin procesar hace más de 1 hora (incluye las que agotaron intentos).
select p.id, p.report_id, p.process_status, p.attempts, p.created_at, p.next_attempt_at
from report_photos p join reports r on r.id = p.report_id
where p.process_status in ('pending', 'failed') and private.is_public(r.status, r.hidden_at, r.public_after)
  and greatest(p.created_at, r.public_after) < now() - interval '1 hour';
-- reintentar (antes de los 7 días): update report_photos set attempts = 0, next_attempt_at = now() where id = '…';

-- Llamadas del cron que no terminaron bien (pg_net guarda las respuestas unas horas).
select id, created, status_code, timed_out, error_msg from net._http_response
where status_code is distinct from 200 order by created desc limit 20;
```

## Nube (un proyecto free)
Un solo proyecto, `clarita-al-rescate` (Free, sa-east-1): la org ya usa el otro cupo free (ADR-0007, actualización 2026-12-10). Hace de staging hasta la beta y será prod; staging y prod se separan en M4.

El CLI 3.x apunta a **local por defecto**: todo comando contra la nube lleva `--remote`.

```
set -a; . ./.env.local; set +a          # SUPABASE_PROJECT_REF y SUPABASE_DB_PASSWORD
pnpm exec supabase link --project-ref "$SUPABASE_PROJECT_REF"
pnpm exec supabase db push --remote     # aplica supabase/migrations
pnpm exec supabase migration list --remote
pnpm exec supabase db query --remote --read-only "select 1"
```

Project ref, claves y contraseña de BD NO van al repo (es público): solo en `.env.local` (ignorado por git) o en GitHub secrets.

Los proyectos free se pausan tras 7 días sin actividad. Decisión del CTO: sin keepalive.
