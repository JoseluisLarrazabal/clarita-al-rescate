# Plan — Esquema v1 de datos (CLA-21)

Pedido del CTO el 2026-12-10. Base: [`architecture.md`](architecture.md), [ADR-0002](adr/0002-supabase.md), [ADR-0006](adr/0006-privacidad-y-abuso.md).

## Entrega
Migración con las 9 tablas, seed con 30 avisos ficticios en Cochabamba, tests pgTAP del esquema, tipos TS regenerados. Las políticas RLS y su CI son CLA-22.

## Decisiones
1. **RLS activada en todas las tablas desde esta migración, sin políticas.** Supabase expone `public` por su API: una tabla sin RLS se puede leer desde internet. Sin políticas nadie entra; CLA-22 abre solo lo necesario. **No se aplica a la nube hasta tener CLA-22.**
2. **Ubicación pública = centro de una cuadrícula fija de 0,003° (~330 m), no un desvío al azar.** Con desvío al azar, varios avisos desde la misma casa se promedian y revelan el punto. Con cuadrícula siempre sale el mismo. Es columna generada: nadie la puede escribir.
3. **Toda distancia que vea un usuario se calcula con `public_location`.** Si se mostrara la distancia a `location`, bastan tres consultas desde puntos distintos para ubicar la casa. Aplica a CLA-22, búsqueda y alertas.
4. **`public_after` y `created_at` los pone la base**, no el cliente. Retraso de 30 min para `sighted` y también para `community`: un perro de barrio está siempre en el mismo lugar y corre el mismo riesgo.
5. **`embedding vector(384)`** por DINOv2 ViT-S/14, candidato del benchmark. `model_version` obligatorio si hay embedding. Cambiar de modelo a otra dimensión = migración + reproceso.
6. **`profiles.is_anonymous` no se crea.** Ya está en `auth.users` y en el token; copiarlo se desactualiza cuando la cuenta se convierte.
7. **Un solo pedido de contacto por persona y aviso:** un rechazo no se puede insistir.
8. **Borrar la cuenta borra todo en cascada** (requisito de las tiendas).
9. `contact_requests.message` se agrega: el flujo F5 pide mensaje y respuesta.
10. Valores cerrados como enums de Postgres, con verificación de tipos contra los de `@clarita/shared`.

## Fuera de este PR
Políticas y vistas públicas (CLA-22) · buckets (CLA-23) · `match_reports()` y cron (M2) · fotos en el seed (no hay Storage todavía).

## Verificación
`db:reset` limpio con seed · 30 avisos · pgTAP verde · tipos sin diferencias · índice HNSW usado en un `explain` · revisión `/code-review`, `/security-review` y de un subagente Opus (datos personales).

## Cambios tras la revisión de seguridad (subagente Opus, 2026-12-10)
La migración no se aplicó a ninguna base con datos, así que se edita en el mismo archivo.

**Entran en este PR**
- A. `hidden` sale de `status` y pasa a `hidden_at`, que solo escribe moderación. Si compartiera columna, un estafador oculto se pondría `active` solo.
- B. `location` y `kind` no se pueden cambiar después de crear el aviso. Mover el pin de a poco revela en qué borde de la cuadrícula está la casa, y mover un aviso viejo publicaba la posición nueva del perro sin retraso. Para corregir se crea otro aviso.
- C. Los perros `community` usan una cuadrícula más gruesa, de 0,009° (~1 km, error máx. ~690 m): 30 minutos de retraso no protegen a un perro que siempre está en el mismo lugar. Se decide ahora porque publicar después una segunda cuadrícula permitiría cruzar las dos. 0,009 es múltiplo exacto de 0,003 (mismo origen): la celda fina cae entera en la gruesa y publicar el mismo perro con dos kinds no se puede intersectar.
- D. Se elimina el índice sobre `location`. **Toda búsqueda, coincidencia y alerta usa `public_location`, también en el servidor.** Si las alertas probaran el punto exacto, variando centro y radio se ubica una casa con unas 40 consultas.
- E. Una sola zona de alerta por persona.
- F. `flags` sobrevive al borrado de cuentas: `reporter_id` queda en null y se guarda una copia del contenido denunciado. Sin eso, el estafador borra su cuenta y desaparece la prueba.
- G. Cola `storage_deletions`: al borrar un aviso se anotan sus archivos. Antes, las fotos públicas quedaban huérfanas para siempre.
- H. Privilegios por defecto cerrados para tablas, funciones y secuencias futuras. Permisos explícitos para `service_role`.
- I. `author_id` deja de ser inmutable por trigger (se controla con permisos), para poder recuperar avisos anónimos al entrar con una cuenta existente.
- J. `seen_at` futuro se ajusta a "ahora" en vez de fallar: un celular con la hora adelantada no debe impedir un aviso.
- K. `next_attempt_at` en fotos para espaciar reintentos; `done` exige también `public_path`; se rechaza un punto vacío.

**Reglas para CLA-22**
1. `reports.location`, `reports.author_id`, `profiles.whatsapp`, `storage_path`, `embedding` y `matches.score` nunca salen a `anon` ni `authenticated`. Test por columna.
2. En cada vista: `revoke all` y después solo `select`. Una vista simple se puede escribir y salta RLS. El test de permisos incluye vistas y funciones.
3. Sesión anónima: puede avisar que vio un perro. No puede publicar perdidos, pedir contacto ni sumar denuncias al ocultamiento automático.
4. Aceptar contacto y revelar WhatsApp solo por función, sin autosolicitudes y con respuesta obligatoria si hay pregunta.
5. Fechas públicas redondeadas; orden por distancia pública y después por `id`.
6. Tests pgTAP en CI.

**Reglas para M2 y M3**
- Coincidencias y avisos push de un avistamiento esperan a su `public_after`. Si no, alguien publica un perro perdido falso y recibe avistamientos en tiempo real. El ejemplo "hace 20 min" de F4 no se puede cumplir.
- Con pocos avisos, filtrar primero por zona y fecha y ordenar exacto; el índice HNSW filtra después y puede devolver de menos. Filtrar siempre por `model_version`.
- "No es" sin aviso propio de perdido no tiene dónde guardarse todavía (F3).
- La limpieza de usuarios anónimos que sugiere Supabase borraría sus avistamientos: no usarla tal cual.
- Quitar el acceso a un contacto ya aceptado y bloquear personas: sin diseño todavía.
- Las copias guardadas en `flags.target_snapshot` son datos personales que sobreviven al borrado de la cuenta: definir plazo de retención (propuesta: 90 días) y avisarlo en la política de privacidad. Solo quien participa en un contacto puede denunciarlo (CLA-22).
