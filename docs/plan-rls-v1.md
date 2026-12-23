# Plan — CLA-22: permisos (RLS v1), vistas públicas y pgTAP en CI

Aprobado por el CTO el 2026-12-10 ("si apruebo tus propuestas de cla 22"): lectura pública por vista sin ubicación exacta, autor ni WhatsApp; datos propios y WhatsApp solo por funciones que comprueban quién llama; crítica Opus antes de implementar.

## Objetivo
Abrir a la app solo lo que M2 necesita para publicar y ver avisos y pedir contacto, con un test por cada dato privado. Después de este PR se puede aplicar el esquema a la nube.

## Modelo de acceso
- Roles: `anon` (sin sesión: web pública y app antes de entrar), `authenticated` (con sesión; la sesión anónima de Supabase también es `authenticated`, con `is_anonymous = true` en el token), `service_role` (Edge Functions, ya tiene todo).
- "Cuenta" = `authenticated` y no anónima: `coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false`. Verificar el nombre del claim con la documentación de Supabase al implementar.
- Las tablas base no se leen desde la app salvo las filas propias. Todo lo ajeno sale por vista o por función.
- Toda función expuesta: `security definer`, `set search_path = ''`, `revoke all ... from public`, `grant execute` solo al rol que la usa.
- Sin vistas públicas (crítica Opus, 2): una vista de `postgres` dispara el lint 0010 en nivel ERROR y, sin `security_barrier`, los filtros del cliente corren sobre filas ocultas. La lectura pública va por funciones `security definer`, que no se inlinean.
- Los chequeos de las políticas que miran filas de otra tabla van en funciones `security definer` del esquema `private` (no expuesto por la API): `private.owns_report(uuid)`, `private.is_account()`.

## Qué se abre
| Objeto | anon | sesión anónima | cuenta |
|---|---|---|---|
| Función `search_reports(lat, lng, radius_m, kinds, max, skip)` | sí | sí | sí |
| Función `get_report(id)` | sí | sí | sí |
| `profiles` propio | — | select, update (`display_name`) | select, update (`display_name`, `whatsapp`) |
| `reports` propios | — | select; insert solo `kind = 'sighted'`; update (`status`, `name`, `description`); delete | select; insert cualquier `kind`; update (`status`, `name`, `description`, `verification_question`); delete |
| `report_attributes` de avisos propios | — | select, insert, update | select, insert, update |
| `contact_requests` (solo avisos `lost` y `sheltered`) | — | — | insert propia; select si es quien pide o el autor del aviso |
| Función `respond_contact_request(id, accept)` | — | — | solo el autor del aviso |
| Función `contact_whatsapp(request_id)` | — | — | solo quien pidió, si está aceptada; devuelve el WhatsApp del autor |
| `flags` | — | — | insert propia; sin select |
| `report_photos`, `matches`, `zone_subscriptions`, `devices`, `storage_deletions` | — | — | — (cerradas; se abren en su issue) |

### Salida pública (`search_reports` y `get_report`)
- Filas: `status = 'active'`, `hidden_at is null`, `public_after <= now()`.
- Columnas: `id`, `kind`, `name`, `description`, `verification_question` (la pregunta sí es pública: el que pide contacto la necesita), `lat`/`lng` de `public_location` (números, no geography), `seen_at` y `published_at` (= `public_after`) redondeados a 15 min con `date_bin`, atributos (`size`, `sex`, `colors`, `has_collar`, `breed_guess`) por left join.
- Nunca: `location`, `author_id`, `created_at` exacto, `public_after` exacto, `hidden_at`.

### `search_reports`
- Distancia y radio siempre contra `public_location` (decisión D). `radius_m` entre 500 y 20 000; `max` ≤ 100; `skip` ≥ 0.
- Orden: distancia pública y después `id` (regla 5). Distancia devuelta redondeada a 100 m.
- Devuelve las mismas columnas que la vista, más `distance_m`.

### Escrituras directas sobre tablas
- `reports.author_id` con default `auth.uid()` y sin grant de insert ni update en esa columna. Policy `with check (author_id = auth.uid())`.
- Sesión anónima: solo `sighted` (regla 3). Un perdido, un refugio o un comunitario exigen cuenta.
- Sin grant de update en `location`, `kind`, `seen_at`, `public_after`, `created_at`, `hidden_at`, `author_id`. El trigger ya bloquea los cuatro primeros; el grant por columna es la segunda barrera.
- `profiles.whatsapp`: solo cuentas (una sesión anónima que se borra en 30 días no debería guardar un teléfono).

### Contacto (regla 4)
- Insert de `contact_requests`: cuenta, `requester_id = auth.uid()` (default), aviso visible públicamente (mismo filtro que `get_report`), el aviso no es propio, `answer` obligatoria si el aviso tiene `verification_question`. Columnas permitidas: `report_id`, `message`, `answer`.
- `respond_contact_request`: solo el autor del aviso, solo desde `pending`; escribe `status` y `decided_at`. Sin update directo.
- `contact_whatsapp`: solo `requester_id`, solo `accepted`, aviso no oculto. Devuelve el WhatsApp del autor del aviso o null si no tiene. El autor no recibe el número de quien pide: quien pide escribe primero.

### Denuncias
- Cuenta; `reporter_id = auth.uid()` (default). Columnas: `target_type`, `target_id`, `reason`.
- Avisos: solo si el aviso es visible públicamente. Solicitudes de contacto: solo si quien denuncia es el autor del aviso (participa). El trigger existente toma la copia.
- Sin select: nadie ve denuncias desde la app. El ocultamiento automático es M3.

## Cambios tras la crítica Opus (2026-12-10)
Mandan sobre lo de arriba si chocan.
1. **Regla de columnas privadas = nunca de otro.** El dueño lee sus propias columnas (`location`, `author_id`, `whatsapp`): las políticas lo necesitan y el ADR ya lo permite. Test por comportamiento: B lee la fila de A y obtiene 0 filas; la salida pública no tiene columnas privadas. `storage_path`, `embedding` y `score` siguen sin grant para nadie.
2. Sin vistas: funciones `security definer` (arriba).
3. Cuenta = `(select (auth.jwt() ->> 'is_anonymous')::boolean) is false`: sin claim no hay cuenta. Claim verificado en la documentación de Supabase.
4. **Tope anti-spam en `reports_before_write`:** más de 10 avisos del mismo autor en la última hora, error. Anónimas: activas en local; en la nube siguen apagadas hasta tener CAPTCHA (M3).
5. **Denuncias sin oráculo de existencia:** el trigger `flags_before_insert` hace los chequeos de visibilidad y participación, con un único mensaje para toda falla, y rechaza denunciarse a sí mismo. La política queda en `reporter_id = auth.uid()` y cuenta.
6. **Inserts con lista de columnas explícita y sin `id`**, `status`, `decided_at`, `hidden_at`, `created_at`, `public_after`: si `id` se pudiera mandar, el error de clave duplicada revelaría avisos ocultos. Test con `has_column_privilege(..., 'INSERT')`.
7. **Lo que distingue sesión anónima de cuenta va en `with check`, no en grants:** `whatsapp is null or <cuenta>`. `verification_question` solo con `kind in ('lost', 'sheltered')` (check de tabla).
8. **Contacto:** solo avisos `lost` y `sheltered` (el autor de un avistamiento anónimo no puede responder). `respond_contact_request` es un solo `update ... where status = 'pending' and <autor> returning`. No se acepta si el autor no tiene WhatsApp. La estafa del falso refugio no la frena la pregunta: se mitiga con textos (M3).
9. **Publicación en tandas de 15 min:** un aviso aparece cuando `date_bin('15 minutes', public_after, '2000-01-01') + 15 min <= now()`, y `published_at` es ese momento. Si no, consultar cada minuto recupera `created_at`.
10. Cuadrícula con `floor` de punto flotante, nunca división entera (trunca hacia cero y rompe el anidado en coordenadas negativas como las de Bolivia). Tests con índices negativos que no son múltiplos de 3.
11. `search_reports`: sin redondeo de distancia (los centros ya son públicos); `operator(extensions.<->)` bajo `search_path = ''`; validar lat, lng y `skip`.
12. CI: probar primero en local si `supabase db start` deja el esquema `auth` completo para el seed; si no, `supabase start -x` con todo excluido salvo base y auth.
13. Inventario: tablas, funciones y vistas de `public` para `anon` y `authenticated`; `reports` fuera de la publicación `supabase_realtime`. La salida pública suma la foto en CLA-23.

## Cambios tras la revisión del código (2026-12-23)
`/code-review high` y un subagente Opus, con los fallos reproducidos en la base local. Mandan sobre lo anterior.
1. **Tope de 10 avisos por hora con contador propio** (`private.report_quota`). Contar filas de `reports` se saltaba borrando avisos y con peticiones en paralelo. Medido por HTTP: 40 simultáneas, 10 aceptadas.
2. **`report_attributes.colors`: máximo 8 y sin nulos.** Un arreglo de 5 millones hacía que una búsqueda pública devolviera 50 MB. `kinds` de `search_reports`: máximo 4.
3. **Cerrar el aviso corta `contact_whatsapp`** (antes solo lo cortaba ocultarlo): quien ya no participa recibía hasta un número nuevo del autor. Decisión del agente, más restrictiva que lo aprobado; el CTO puede revertirla quitando `r.status = 'active'`.
4. **Quien pidió contacto puede denunciar el aviso aunque esté cerrado u oculto.** Antes, el estafador cerraba el aviso y nadie podía denunciarlo. La copia de la denuncia suma `verification_question` y `breed_guess`, que también son texto público.
5. `respond_contact_request` con `accept` nulo no decide nada (antes rechazaba sin vuelta atrás).
6. Pregunta de verificación o respuesta en blanco no valen; `seen_at` desde 2020; coordenadas NaN rechazadas.

Quedan para M3, anotados en el backlog: borrado de avisos con solicitudes (borra la prueba de la víctima), aviso oculto que su autor aún edita o borra, y tope de `contact_requests` y `flags`.

## Corrección de la cuadrícula (comentario de Codex en CLA-22)
`public_location` calcula la celda gruesa desde la fina: `floor(floor(x / 0.003) / 3)`. Así un punto en un borde nunca cae en celdas que no encajan. Se edita la migración de CLA-21 en su lugar: no está aplicada en ninguna base con datos (la nube solo tiene la de extensiones). Test: puntos sobre bordes de las dos cuadrículas.

## Configuración
- `supabase/config.jsonc`: `enable_anonymous_sign_ins: true`, solo local (ADR-0002: avistar sin cuenta). En la nube sigue apagado hasta tener CAPTCHA (M3). No usar `supabase config push`.

## CI
Job nuevo `db` en `ci.yml`: Supabase CLI del lockfile, `supabase db start` (solo Postgres, sin el resto del stack, si alcanza para el seed), `supabase db reset`, `supabase test db`. Si el seed necesita el stack completo, se levanta con `-x` para excluir lo que sobra. Se agrega `db` como check requerido en `main` después del primer verde.

## Tests pgTAP (archivo nuevo `supabase/tests/rls_v1.test.sql`)
Simulan cada rol con `set local role` y `request.jwt.claims` (`sub`, `role`, `is_anonymous`).
1. Por columna: `location`, `author_id`, `whatsapp`, `storage_path`, `embedding`, `score` no se leen como `anon` ni `authenticated` (privilegios con `has_column_privilege` y lectura real que falla).
2. No hay vistas en `public`; cada función expuesta tiene exactamente los grants de la tabla.
3. La salida pública no muestra ocultos, cerrados ni avisos antes de `public_after`; las fechas salen redondeadas.
4. `search_reports` ordena por distancia pública e `id`; un punto exacto no cambia el resultado dentro de la misma celda.
5. Sesión anónima: avistamiento sí; perdido, contacto, denuncia y WhatsApp no.
6. Cuenta: no lee ni edita avisos ajenos, no cambia `author_id`, `location`, `kind` ni `hidden_at`.
7. Contacto: sin autosolicitud; respuesta obligatoria; solo el autor responde; WhatsApp solo al que pidió y aceptado; un tercero no ve la solicitud.
8. Denuncia de solicitud solo por quien participa.
9. Inventario: toda tabla de `public` tiene RLS; ninguna función de `public` es ejecutable por `anon` salvo `search_reports`.

## Archivos
- `supabase/migrations/<ts>_rls_v1.sql` (nuevo) · `supabase/migrations/20261210120000_schema_v1.sql` (solo la cuadrícula) · `supabase/tests/rls_v1.test.sql` · `supabase/tests/schema_v1.test.sql` (bordes de cuadrícula) · `supabase/config.jsonc` · `.github/workflows/ci.yml` · `packages/shared/src/database.types.ts` · `docs/architecture.md` (seguridad) · `docs/handoff.md`.

## Fuera de alcance
Fotos y Storage (CLA-23) · coincidencias, "¿Es él?" y reclamar avisos anónimos al crear cuenta (M2) · zonas, push, ocultamiento automático, rate limit y CAPTCHA (M3) · quitar un contacto ya aceptado y bloquear personas (sin diseño).

## Verificación
`db:reset` limpio · `db:test` verde (los 81 de CLA-21 + los nuevos) · `db lint` sin errores · `db:types` sin diferencias en una segunda pasada · prueba real contra la API local: anon y sesión ven `search_reports` y `get_report` sin columnas privadas, 401/403 en tablas cerradas · job `db` verde en el PR · gates: `/code-review`, `/ponytail-review`, `/security-review`, revisión Opus.

## Después del merge
`supabase db push --remote` con las tres migraciones, `db lint --remote`, prueba como anon contra la nube. Se anota en el handoff.
