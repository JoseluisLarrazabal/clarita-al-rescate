# Plan — App del MVP (M2 en el teléfono y lo que le falta a la base)

Escrito por el agente el 2026-12-23 bajo el objetivo del CTO de avanzar sin pausa. Las decisiones marcadas **CTO** esperan su palabra; el resto se puede cambiar sin costo grande. Base: [`ux-flows.md`](ux-flows.md), [`DESIGN.md`](DESIGN.md), [`brand.md`](brand.md) (textos), [`plan-rls-v1.md`](plan-rls-v1.md), [`plan-storage-v1.md`](plan-storage-v1.md), [`plan-pipeline-v1.md`](plan-pipeline-v1.md).

## Orden (un PR por fila)
| # | PR | Issues | Depende de |
|---|---|---|---|
| 1 | Base para la app: migración `app_v1` | parte de M2-03, 05, 10, 13, 16 | pipeline mergeado |
| 2 | Cerca (lista) y detalle, sin sesión | M2-10, M2-14 | 1 |
| 3 | Sesión anónima, publicar avistamiento, cola sin red | M2-01 (parte), M2-03, M2-05 | 2 |
| 4 | Cuenta por correo, perfil y WhatsApp | M2-01, M2-02 | 3 |
| 5 | Publicar perdido, Mis avisos, reunido | M2-04, M2-16, M2-17 | 4 |
| 6 | Coincidencias "¿Es él?" y contacto | M2-13, M2-15 | 5 |
| 7 | Mapa | M2-11 | build propio |
| — | Buscar con foto | M2-12 | **gate M0 (CLA-28)** |

## Migración `app_v1`
Hecha (`20261223200000_app_v1.sql`). Llamadas, ejemplos y códigos de error: [`../supabase/README.md`](../supabase/README.md). Lo decidido al construirla:
- **`publish_report(...)`**: crea aviso, atributos y fotos en una transacción y devuelve el id. `security invoker`: valen los mismos permisos, políticas y topes de antes. Lleva `client_ref uuid`, único por autor: si la respuesta se pierde y la cola reintenta, devuelve el aviso ya creado sin duplicarlo ni gastar cupo, también con dos llamadas a la vez. Las fotos se suben antes; si nunca se publica, la limpieza de 24 h las borra.
- **El insert directo en `reports` se mantiene:** con `security invoker` la función necesita esos mismos permisos, y el insert suelto no permite nada que ella no permita (mismas políticas y tope). Lo único que se puede hacer por ahí es un aviso sin fotos. La app publica solo por la función.
- **`search_reports`**: `seen_since` compara con la `seen_at` redondeada, la que ya es pública (con la exacta, afinando el filtro se deducía). La regla de "público" va en línea, como en `match_reports`: con 10.000 avisos y el índice recorriendo casi todos, pasó de 77–260 ms a 12–36 ms (p50, máquina cargada).
- **`closed_at`** en `reports`, puesta por la base al salir de `active` y borrada al volver; de `closed` a `reunited` toma la fecha del reencuentro. `reunited` es final. En filas cerradas antes de esta migración queda null. Reabrir desde `closed` gasta un cupo de la hora (el mismo tope de publicar): abrir y cerrar en bucle recalcularía coincidencias bajo un candado global.
- **`report_matches(report_id)`**: solo el autor de un perdido activo y no oculto. Columnas públicas del otro aviso, `match_id`, `match_status` y `similarity`; nunca score ni fechas del par. Los confirmados primero y después por score; sin rechazados, sin avisos que ya no son públicos ni sin ninguna foto procesada; máximo 10.
- **Sin "uno por autor"** (ni al leer ni al guardar): tras rechazar A aparecía B, y eso delataba que eran de la misma persona. Además, el segundo avistamiento de un voluntario no salía nunca si el perdido se publicaba después. `match_reports` guarda hasta 50 pares por cálculo.
- **Hora exacta:** `match_reports` filtra y puntúa con las dos `seen_at` redondeadas a la tanda de 15 min. Con la exacta, perdidos falsos y búsqueda binaria sobre `report_matches` la deducían al segundo.
- **Costo** (10.000 avisos × 1 foto y 2.000 × 5, `match_reports` de un perdido): p95 ~120 ms y ~235 ms, igual que antes del cambio. `date_bin` va en línea: con `private.bin15` por fila eran ~250 ms en el primer caso.
- **`similarity` (provisional, SIN CALIBRAR):** `high` con score ≥ 0,65, `medium` el resto; vive en `private.similarity`. No hay piso: esconder por score puede esconder al perro correcto (distancia y fecha solas dan R@10 0,86). El 0,65 sale de la caché de embeddings de la fase 2 de [`ml/benchmark-preliminar.md`](ml/benchmark-preliminar.md) (Tulum, DINOv2 con recorte, mismos pesos del híbrido; 82 pares del mismo perro y 7.424 de perros distintos): entre los 10 primeros de cada consulta, con ≥ 0,65 el 56 % es el mismo perro (contra ~10 % con ≥ 0,45), lo pasan el 23 % de los pares correctos y el 0,2 % de los otros. Es otra zona y el recorte no es el de producción (sin el margen del 10 %): se recalibra con fotos de Cochabamba.
- **`decide_match(match_id, is_same)`**: solo el autor del perdido, solo desde `suggested`, con quién y cuándo. Confirmar exige que el candidato siga visible como en `report_matches` (si no, `false`); rechazar y deshacer, no. **Se puede deshacer** (sin `is_same`): un toque por error en "No es" escondería para siempre al perro que se busca, y deshacer no afecta a nadie más.
- **Mis avisos sin función propia:** con las políticas de hoy el autor lee sus avisos, atributos, fotos y solicitudes; faltaba solo el permiso de lectura de `bbox`. `storage_path`, `embedding` y `score` siguen sin lectura. Las coincidencias, con `report_matches` por cada perdido activo.

### Riesgos aceptados (revisar en M3, con CAPTCHA y moderación)
- **Llenar la lista.** Avistamientos falsos pueden ocupar los 10 lugares que ve un dueño (ya se podía con varias sesiones anónimas; tras cada "No es" entra el siguiente). Al revés no: al procesar un avistamiento entran hasta 5 perdidos por autor, así que tapar al dueño real pide 10 cuentas. Quien tenga más de 5 perdidos activos cerca puede quedarse sin alguna coincidencia por esa vía.
- **Cambio de foto.** Un autor hostil puede cambiar las fotos de su aviso después de la coincidencia: el dueño ve la foto nueva con la similitud de la anterior (el score no baja).

## Decisiones de la app
- **Datos:** `supabase-js` + TanStack Query. Respuestas validadas con Zod en el borde. Leer no crea sesión; la sesión anónima nace al publicar, no al abrir la app (el backlog decía "al abrir"): menos usuarios fantasma y menos datos guardados de quien solo mira.
- **Sesión guardada** en AsyncStorage, como indica Supabase, con `android:allowBackup=false` para que no salga en la copia de Google. Un error pasajero al renovar no la borra (ver "Publicar avistamiento").
- **Ubicación:** se pide al tocar "Usar mi ubicación", con explicación antes del aviso del sistema. Sin permiso: elegir zona de una lista fija de Cochabamba. La búsqueda manda el centro redondeado a 3 decimales (unos 110 m): el servidor no necesita más.
- **Cola sin red:** un avistamiento a la vez en almacenamiento local, con la foto copiada al directorio de la app. Se envía al publicar, al volver la app al frente y al recuperar la señal. Se borra al confirmarse. Sin tarea en segundo plano en el MVP: el texto no promete más ("Se subirá cuando tengas señal" pasa a "Se subirá cuando abras la app con señal").
- **Foto:** cámara o galería, reducida a 1600 px y JPEG 80 en el teléfono, sin EXIF. La ubicación nunca se lee del EXIF.
- **Cuenta:** código por correo para convertir la sesión anónima sin perder avisos. Google necesita credenciales OAuth: **CTO**. Apple va con iOS (M4-14).
- **Mapa:** MapLibre con teselas de OpenFreeMap, sin clave ni tarjeta. No corre en Expo Go: necesita build propio. Elegir punto en F1 y F2 usa GPS o zona de la lista hasta que haya mapa.
- **Sin perro en la foto:** el aviso de F1 llega después, en Mis avisos, porque la foto se procesa al hacerse público el aviso.
- **Candidatos inmediatos** de F1 y F2: dependen de buscar con foto (gate). Hasta entonces, el texto es "Te avisamos si aparece uno parecido".

## Publicar avistamiento (fila 3, hecha 2026-12-23)
Pantalla `app/vi.tsx`; cola en `lib/outbox.ts`; la decisión "error a siguiente paso" y la forma del registro, en `packages/shared/src/queue.ts` (con tests).
- **Entrada:** botón fijo "Vi un perrito" bajo la lista de Cerca, no flotante: no tapa tarjetas ni la barra.
- **Cámara y ubicación solas** solo si el permiso ya estaba dado. La ubicación se pide **con la foto en mano**: con la cámara encima la app no está a la vista y Android no entrega la posición (comprobado: fallaba).
- **Uno a la vez:** con un aviso pendiente no se carga otro hasta enviarlo o descartarlo. `enqueue` recibe el `client_ref` que se corrige y no reemplaza otro pendiente; el doble toque no abre dos formularios (`router.navigate`).
- **Reintentos:** dos intentos como mucho por envío. "fix" (la base lo rechaza) no se reintenta solo; se corrige con el mismo `client_ref`. Solo el id devuelto por `publish_report` confirma: un 204 o un 200 vacío se reintentan.
- **Sesión:** solo se crea otra si la guardada está muerta o la base dice que el usuario no existe (`23503`). auth-js borra la sesión ante casi cualquier error al renovar que no sea red, 500–504 o 520–530 (429, 402, 403, proyecto pausado…), con solo abrir la app; por eso `lib/supabase.ts` usa un `fetch` propio que, al renovar, deja pasar únicamente un token o un código de sesión muerta y convierte lo demás en 503. El mismo `fetch` pone un tope de 15 s a todo Auth. Costo: ante un 429, auth-js reintenta unas 8 veces en 30 s. Leer avisos usa otro cliente, siempre sin sesión (`reader`): no espera esos reintentos y la zona buscada no va junto con la identidad.
- **Descartar perdura:** primero se guarda `discarding` en el registro y después se toca la red; con esa marca nunca se publica y el borrado se termina al volver la señal o al reabrir. Si ya se había llamado a `publish_report`, se borra en la base por `client_ref`; si se intentó con otra identidad, se avisa que no se puede confirmar. Las escrituras del registro van en fila para que el envío en curso no pise la marca.
- **Guardar:** cada foto tiene nombre propio; la anterior y la temporal se borran recién después de escribir el registro. Sin registro, la carpeta de fotos se vacía; si el disco no se puede leer, no se envía ni se escribe encima hasta leerlo.
- **Punto exacto:** al publicar solo vale una posición guardada de hasta 15 s y 50 m (Cerca sigue con 2 min y 500 m).
- **En el teléfono:** el registro lleva el punto exacto, en el almacenamiento privado de la app y sin copia de Google (`allowBackup=false`); no se escribe en logs ni en rutas.
- **Tests:** `apps/mobile/lib/*.test.mjs` (`node --test`) corren la cola, la sesión y la foto con el supabase-js real y el teléfono y el servidor simulados en `lib/testing/`.
- **Límites conocidos:** si Android mata la app con la cámara abierta se pierde esa foto (no se usa `getPendingResultAsync`); la lista de Cerca no se refresca sola al publicar (el aviso tarda ~45 min en verse); si la sesión muere justo después de una respuesta perdida, el reintento publica con la identidad nueva y puede quedar duplicado.

## Cuenta, perfil y WhatsApp (fila 4, hecha 2026-12-23)
Pantallas `app/entrar.tsx` y `app/perfil.tsx`, cuenta en "Mis avisos"; lógica en `lib/account.ts`; número en `packages/shared/src/profile.ts`.
- **Confirmación de correo activa** (`enable_confirmations = true`). Sin ella, `updateUser({ email })` daba cuenta permanente sin verificar y se podía tomar el correo de otra persona. Sin cambios de SQL.
- **Dos caminos:** sin sesión, `signInWithOtp` (entra o crea). Con sesión anónima, `updateUser` sobre el mismo usuario: el `id` y sus avisos se conservan. `verifyOtp` usa `email` o `email_change` según el camino.
- **Cuenta = token con `is_anonymous = false`**, que es lo que mira `private.is_account()`. No se confía en `user.email` ni en `user.is_anonymous`; un token viejo se renueva.
- **Correo ya usado** (`email_exists`): se avisa antes, sin afirmar que haya cuenta, y se entra con `signInWithOtp`. Los avisos anónimos no se migran.
- **Código de 8 dígitos** (decisión del chairman en la revisión de `feat/cuenta`): probar códigos solo lo frena un límite por IP.
- **Con un aviso en cola** no se entra a otra cuenta ni se sale; vincular al mismo usuario sí. El cambio de identidad corre dentro del candado de la cola (`withQueueIdle`): no hay envío a medias mientras cambia.
- **Código pendiente:** correo, camino y hora en AsyncStorage (`clarita.entrar`), 1 h. Sobrevive a salir a la app de correo y a que Android cierre la app; al abrir se borra el vencido. Se muestra sin esperar a la red. "Cambiar correo" no lo borra hasta que salga otro. El correo no va en logs ni en rutas.
- **Cerrar sesión:** `signOut({ scope: "local" })` y se borra el perfil de la caché. No se ofrece a una sesión anónima. Sin red y con el token vencido sale al primer intento (no se revoca en el servidor).
- **Sesión de cuenta que se cierra sola:** una marca sin datos (`clarita.cuenta`) impide crear una anónima en su lugar. El aviso espera en la cola; se puede entrar de nuevo ("Entrar" avisa que saldrá con la cuenta que se use), **Seguir sin cuenta** (quita la marca) o descartarlo. La marca se quita solo si la persona lo pide. Sin poder leerla no se crea la anónima.
- **Alta anónima tardía:** cambiar de identidad espera (hasta 30 s) el `ensureSession` que el envío dejó de esperar; si no termina, pide volver a intentar.
- **Perfil:** se guarda solo lo que la persona cambió; lo que se intentó y falló vuelve a ir (pudo guardarse).
- **`bad_jwt`:** antes de soltar una sesión se renueva (`renewOrDrop`); solo se suelta si la renovación la da por muerta.
- **`/recover`** comparte el código con la entrada: su plantilla es la del código.
- **WhatsApp:** 8 dígitos con 6 o 7 se guardan con `+591`; otro país con `+`; vacío borra. La base solo exige E.164.
- **Exigir cuenta** (filas 5 y 6): `useRequireAccount()` devuelve una función que responde `true` o abre `/entrar`; al entrar se vuelve con `router.back()`.

### Límites y riesgos conocidos
- **Borrar la cuenta desde la app no existe** y Google Play lo exige (con una vía web además) para apps que crean cuentas. Falta función en la base (borrar usuario, avisos, fotos y perfil) y pantalla. Bloquea la publicación, no la beta interna.
- `email_exists` sale también con un correo **sin confirmar**: basta con que alguien haya pedido un código. Lo puede causar la propia persona (pide código sin sesión, publica anónimo, vuelve) o un tercero que pida un código con un correo ajeno; el dueño tiene que elegir entre seguir con ese correo (pierde el control de sus avisos anónimos) o usar otro.
- `updateUser` y `signInWithOtp` permiten saber si un correo está registrado (comportamiento de Auth). Probar códigos solo lo frena el límite por IP de `/verify`: el CAPTCHA no cubre esa ruta.
- Aviso que ya se había intentado publicar con una cuenta que luego se cerró sola: no se puede saber si quedó publicado. Al descartarlo puede seguir publicado; con **Seguir sin cuenta** o entrando con otro correo puede quedar duplicado (la clave única es `author_id` + `client_ref`).
- Perfil sin aviso al salir con cambios sin guardar.

## Publicar perdido (fila 5, primera mitad; CLA-44, 2026-12-23)
Pantalla `app/perdi.tsx`; lo que comparte con `vi.tsx`, en `components/ReportForm.tsx`; fotos en `components/PhotoList.tsx`. Falta la segunda mitad: Mis avisos y reunido.
- **Cuenta:** "Entrar" se abre solo, una vez, y al volver está el formulario. Si el teléfono recuerda una cuenta (`clarita.cuenta`), el formulario se abre sin esperar a Auth (sin señal y con el token vencido tardaba 25 s en blanco) y el aviso queda en cola. La decisión es `canWrite`, en `lib/account.ts`.
- **Obligatorio:** lo que exige la base (foto, lugar, fecha). El lugar no se toma del GPS solo: quien perdió al perro casi nunca está donde se perdió.
- **Fecha:** opciones rápidas y "Otra fecha" escrita (dd/mm/aaaa, con la fecha en palabras debajo). Sin selector nativo: no suma dependencia, sirve igual en Android e iOS y con lector de pantalla. "Hoy" es el momento; los demás días, al mediodía.
- **Cola:** la misma, con `kind` y 1 a 5 fotos; cada una guarda su ruta y si ya subió. Un corte no vuelve a subir las que están; no se publica hasta tenerlas todas. Un perdido nunca crea sesión anónima: sin cuenta espera (`problem: "account"`) y sale al entrar.
- **Descartar:** la app no borra originales (`plan-storage-v1.md`): las fotos subidas y sin publicar las borra la limpieza de 24 h, así descartar no espera a la red. Solo se toca la red si se llegó a publicar. El registro guarda con qué usuarios se intentó (`triedBy`): si alguno no es el actual, se avisa que puede seguir publicado.
- **Fotos:** un solo candado entre elegir o tomar y publicar. Al arrancar se borra `cache/ImagePicker` (originales con GPS que quedan si Android mata la app al procesarlos).
- **Límites conocidos:**
  - Lo escrito no se guarda en disco: se pierde si Android cierra la app (p. ej. con la cámara y poca memoria) o si se cambia el tamaño de letra del sistema con el formulario abierto (la actividad se recrea; visto en el emulador con Expo Go). También pasa en `vi.tsx`. **Medir en un teléfono real** antes de decidir si se guarda un borrador.
  - Con un aviso que la cuenta A intentó publicar, entrar como B lo vuelve a publicar como B: puede quedar duplicado.
  - Con una zona ya elegida, tocar "Mi ubicación", dar el permiso en Ajustes y volver deja la zona: hay que tocar de nuevo. Es a propósito: volver de la galería no puede cambiar el lugar.
  - "Quitar" no pide confirmar: una foto de la cámara que se quita no está en la galería.
  - `orderedSelection` es solo de iOS: en Android la selección múltiple llegó en orden inverso al tocado; la portada se elige con "Poner primera".

## Mis avisos y reunido (fila 5, segunda mitad; M2-16 y M2-17)
Pantallas: la lista en la pestaña "Mis avisos", `app/mio/[id]/index.tsx` y `editar.tsx`; datos en `lib/mine.ts`; la frase de cada aviso, el orden y los cambios a escribir, en `packages/shared/src/mine.ts` (con tests). Sin cambios de SQL.
- **Lectura:** tablas propias con el cliente con sesión (RLS) y filtro por autor. También con sesión anónima: lo publicado sin cuenta en este teléfono. Sin sesión no se pide nada: mirar no crea ninguna. El detalle sale de la misma lista, sin otra consulta.
- **Una frase por aviso,** en este orden: oculto, reunido, cerrado, todavía no se ve, foto en proceso, foto rechazada, sin perro, publicado. "Todavía no se ve" usa la regla de la base (tanda de 15 min de `public_after`) contra la hora de la última lectura.
- **Foto sin procesar:** el marcador de perro de siempre; la original no se lee desde la app.
- **Editar:** nombre, descripción, pregunta (perdido y en refugio) y señas; nunca lugar, fecha, tipo ni fotos. Solo se escribe lo que cambió; tras un intento fallido va todo.
- **Confirmar:** solo lo que no se deshace (reunido y borrar). Cerrar y reabrir van directo; reabrir gasta cupo de la hora.
- **Una escritura que afecta 0 filas es un error.** Borrar no cuenta filas: vuelve a leer.
- **Borrar con un envío en cola** del mismo `client_ref`: primero se marca para descartar (así no se vuelve a publicar) y después se borra. Sin señal avisa que falló, y la cola lo termina de borrar al volver.
- **Oculto por moderación:** solo lectura, sin editar, cerrar, reunir ni borrar.
- **Caché:** publicar, editar, cerrar y borrar refrescan Mis avisos y Cerca. Al cerrar sesión o cambiar de usuario se quita lo de "profile" y "mine".
- **Fuera:** la historia de reencuentro (F6, opcional). La pregunta de ADR-0008 (si el aviso que ayudó salió de la app) **no se hace: no hay dónde guardar la respuesta**; pide una migración.
- **Límites conocidos:**
  - Con el reloj del teléfono mal puesto, "Todavía no se ve" puede acabar antes o después de tiempo.
  - La frase cambia al volver a la pestaña o a la app, o al deslizar para actualizar; no sola.
  - Hasta 100 avisos, sin paginar.
  - Cerca ya cargada sin señal puede seguir mostrando un aviso borrado hasta que vuelva.

## Coincidencias y contacto (fila 6, M2-13, M2-15 y M3-11)
Pantallas: `app/mio/[id]/parecidos.tsx` (lista y comparación en una hoja), el detalle público `app/a/[id].tsx` (`components/useContact.tsx`), el aviso propio (`components/Requests.tsx`) y Mis avisos (`components/SentRequests.tsx`); datos en `lib/contact.ts`; lógica pura en `packages/shared/src/contact.ts`. Sin cambios de SQL.

- **Candidatos:** `report_matches`, solo con el perdido activo y ya visible. Palabras, nunca números. En la lista de Mis avisos se pide uno por perdido activo (casi siempre hay uno): sin notificaciones es donde la persona se entera.
- **Comparar:** una hoja sobre la lista, con las dos portadas enteras (sin recortar). "No es" pasa al siguiente y se puede deshacer; un confirmado también. Con un refugio, "Es él" lleva al aviso para pedir contacto. Con un avistamiento no hay contacto (la base no lo permite): se muestra la zona aproximada y cuándo lo vieron.
- **Solicitudes:** dos consultas (enviadas y recibidas) bajo una clave `["contacts", usuario]`, con las columnas listadas (la lectura es por columna). No hay cola sin red: se envía con señal o se vuelve a intentar.
- **Enviadas:** el aviso se lee como lo ve cualquiera (`get_report` sin sesión). Cerrado, oculto o borrado, se muestra "ya no está disponible" con el estado de la solicitud.
- **Responder:** aceptar y no aceptar se confirman, porque ninguna se puede cambiar. Sin WhatsApp guardado no se ofrece aceptar. Con el aviso cerrado u oculto no se ofrece responder.
- **WhatsApp:** `contact_whatsapp` se llama al tocar el botón; el número se valida como E.164, va a `https://wa.me/<dígitos>` y no se guarda en disco, caché, rutas ni registro.
- **Texto ajeno** (mensaje, respuesta, nombre, señas, raza, pregunta): se limpia al leerlo (`cleanText`: fuera controles, marcas de dirección e invisibles; saltos y espacios seguidos, uno), siempre `Text` sin enlaces; mensaje y respuesta van como cita. Sin el invisible de unión, un emoji compuesto se ve como sus partes.
- **Lo confirmado se ve ya:** pedir, responder y decidir escriben en la caché lo que la base confirmó y releen detrás. Con la respuesta perdida al responder, se dice que no se sabe cómo quedó.
- **Lista de recibidas:** por antigüedad, así el número de cada una no cambia y al releer nada se mueve. La hoja de confirmar guarda la solicitud entera y muestra el número que se va a compartir.
- **Al día:** deslizar relee contactos, coincidencias y los avisos pedidos aunque sean recientes; al volver a la pantalla, solo lo de más de 1 min. Contactos, coincidencias y perfil solo se piden mientras la cuenta abierta sea esa.
- **Caché:** al cerrar sesión o cambiar de usuario se quita lo de "contacts" y "matches".
- **Cuenta suspendida:** la base lo dice con `KR008` (mientras dure el token) y Auth, al renovar, con `user_banned` (400, "Invalid Refresh Token: User Banned"). En los dos casos la cola queda en `problem: "suspended"` y no se reintenta sola. Con `user_banned` además: la app lo anota (`clarita.suspendida`), deja que auth-js lo vea (suelta la sesión, sin reintentos), no crea una sesión anónima y "Mis avisos" solo ofrece cerrar sesión. La marca se borra al salir o cuando Auth vuelve a dar un token. Si la suspensión se levanta después de soltada la sesión, la persona cierra sesión y vuelve a entrar.

### Límites conocidos
- **Sin notificaciones:** una solicitud o una coincidencia se ven al abrir la app. Se vuelven a pedir al entrar a la pantalla (si tienen más de 1 min) o al deslizar (siempre).
- **Deshacer "No es"** solo mientras la app siga abierta: los rechazados no salen de `report_matches` y se guardan en memoria.
- **Sin denunciar:** un mensaje estafador solo se puede no aceptar. Falta el botón (M3).
- Hasta 100 solicitudes por lado y 20 enviadas a la vista, sin paginar.
- El mensaje escrito y sin enviar se pierde al salir del aviso.
- Aceptada la solicitud, quien pidió tiene el número: cerrar el aviso solo impide verlo de nuevo en la app.
- El número pasa a la app que abra el enlace (WhatsApp o el navegador).

## Necesita al CTO
1. Cuenta de Supabase y proyecto activo, para probar contra la nube.
2. ~~Identificador de la app~~: `app.claritaalrescate` en Android e iOS, aprobado por el CTO el 2026-12-23. No se puede cambiar después de publicar.
3. Credenciales OAuth de Google y un SMTP para los códigos. El CTO acepta (2026-12-23) seguir por ahora sin SMTP: en la nube solo recibe códigos el equipo del proyecto. **Hace falta antes de abrir la beta.**
4. Dominio para universal links y la web pública, o quedarse con la URL de Supabase.

## Verificación por PR
`typecheck`, `lint`, `test`, `build`, pgTAP si toca la base; recorrido real en el emulador contra Supabase local, con y sin red, permisos negados y letra al 200 %; gate de UI y gate sensible en 1, 3, 4 y 6.
