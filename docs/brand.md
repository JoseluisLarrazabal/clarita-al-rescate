# Marca — Clarita al Rescate

## Esencia
- **Nombre:** Clarita al Rescate. "Clarita" = claridad y luz; también nombre cariñoso, cercano.
- **Promesa:** una foto basta para ayudar a un perrito a volver a casa.
- **Personalidad:** cálida, confiable, urgente sin alarmismo, local (Cochabamba).
- **No es:** infantil, lastimera, de culpa, de "caridad".

## Voz
- Tuteo boliviano, frases cortas, verbos de acción.
- Esperanza concreta: "Vieron a un perrito parecido a Toby a 1,2 km", no "¡No pierdas la esperanza!".
- Sin culpa al dueño. Sin dramatizar el estado del perro.
- La tecnología se explica en humano: "La app sugiere, tú decides."
- Seguridad sin miedo: "Nunca pagues por adelantado para recuperar a tu perrito."

## Jerarquía visual (reglas)
1. La foto del perro manda en tarjetas y detalle.
2. Estado siempre con color + icono + texto: **Perdido · Avistado · En refugio · Reunido** (+ Comunitario). Distinguibles también por luminosidad.
3. Segundo nivel: distancia y "hace X". Tercero: barrio.
4. Una acción primaria por pantalla, abajo, en la zona del pulgar.
5. AA mínimo; targets ≥ 48; legible a pleno sol.

## Bake-off visual (M1-01)
Dos direcciones generadas con un brief común; la decisión es del CTO.
Brief y fuentes: [`design/bakeoff/`](design/bakeoff/). Canvases privados en claude.ai (dueño: CTO).

- **A — "Luz de tarde sobre el valle"** (taste-skill + high-end): verde eucalipto #1E5B50 dominante sobre blanco verdoso #EFF2EE, acento sol #F2B544; Gabarito + Figtree; radios generosos (pill, 20 px), sombras tintadas. Estados: Perdido ají #8F1D2C · En refugio cielo #3A6EA5 · Avistado sol #F2B544 · Reunido hoja #D4EDDC. Fuerte: cálido, premium, local. Débil: el CTA y "Reunido" comparten familia verde; menos legible a pleno sol.
- **B — "Señalética cívica"** (impeccable): fondo acera #F2F5F6, tinta asfalto #11181C, CTA único azul #0B57D0; Barlow Condensed + Atkinson Hyperlegible; bordes de 2 px, sin sombras. Estados: Perdido #9B1C14 · Reunido #2E9E4F · En refugio #62BFDB · Avistado #FFD500, ordenados por luminosidad. Fuerte: legibilidad en la calle, accesibilidad, estados inequívocos. Débil: más frío/institucional, menos "cariño".
- **Decisión del CTO (2026-12-09):** propuesta **A**, a iterar con `impeccable` (crítica/auditoría) + `design-taste-frontend` (refinamiento). Puntos a resolver en la iteración: separar CTA de "Reunido", legibilidad a pleno sol, calidad de ilustraciones de perro.

### Resultado de la iteración (A v2, 2026-12-10)
Crítica `impeccable` + refinamiento `design-taste-frontend`. Fuentes: [`design/A-v2/`](design/A-v2/) (incluye `CRITIQUE.md` y `RATIONALE.md`).
- CTA = única píldora sólida eucalipto; Reunido pasa a lima claro con aro, nunca botón.
- Mínimo 14 px; controles con aro de 2 px (≥ 3,7:1) para leer a pleno sol.
- 5.º estado "Comunitario"; estados distinguibles en grises.
- Detalle: "Solicitar contacto", "Zona aproximada", aviso anti-estafa.
- 5 ilustraciones de perros criollos en 3 tamaños.

Design system final: [`DESIGN.md`](DESIGN.md).

## Microcopy es-BO (CLA-35 · M1-03)
Fuente única de los textos de la app. Tuteo, frases cortas, sin signos de exclamación salvo en un reencuentro. `{…}` es una variable.

**Palabras fijas:** aviso (no "post" ni "reporte") · avistamiento · zona aproximada · solicitud de contacto · "perrito" en acciones y vacíos, "perro" en datos. "Denunciar" es avisar de un abuso: nunca "reportar", que se confunde con publicar un aviso.

### Estados del aviso
| Estado | Etiqueta | Explicación en el detalle |
|---|---|---|
| `lost` | Perdido | Su familia lo está buscando. |
| `sighted` | Avistado | Alguien lo vio en la calle. |
| `sheltered` | En refugio | Está a salvo y buscan a su familia. |
| `community` | Comunitario | Vive en el barrio y los vecinos lo cuidan. No está perdido. |
| `reunited` | Reunido | Ya está en casa. |

### Vacíos
| Pantalla | Texto | Acción |
|---|---|---|
| Cerca | Todavía no hay avisos cerca. Si ves un perrito, sé la primera persona en ayudar. | Vi un perrito |
| Buscar, sin candidatos | Nada parecido por ahora. Te avisamos si aparece. | Ampliar la zona |
| Mis avisos | Aquí vas a ver los avisos que publiques. | Perdí a mi perrito |
| Alertas | Todavía no tienes alertas. Elige una zona y te avisamos cuando alguien publique cerca. | Elegir zona |
| Solicitudes de contacto | Nadie te escribió todavía. Compartir el aviso ayuda. (Hasta que exista compartir: solo la primera frase.) | Compartir |

Cerca, con un filtro de estado o de fecha activo: **No hay avisos con estos filtros.** Acción: **Quitar filtros**.

**Vi un perrito** es la acción primaria de Cerca: botón fijo sobre la barra, con o sin avisos. En el vacío sin filtro, **Ampliar la zona** queda como secundaria.

"Te avisamos si aparece" solo se muestra si la persona tiene un aviso de perdido y las notificaciones activas. Si no, el texto termina en "por ahora".

### Permisos (antes del cuadro del sistema)
| Permiso | Texto | Si dice que no |
|---|---|---|
| Cámara | Necesitamos la cámara para tomar la foto del perrito. | Puedes elegir una foto de tu galería. |
| Ubicación, al buscar | Usamos tu ubicación para mostrarte los avisos cercanos. Los demás no la ven. | Sin permiso de ubicación. Elige tu zona de la lista. |
| Ubicación, al publicar | Usamos tu ubicación para mostrar dónde lo viste. Los demás solo ven una zona aproximada. | Sin permiso de ubicación. Elige tu zona de la lista. |
| Notificaciones | Te avisamos si aparece un perrito parecido al tuyo. | Puedes activarlas después en Alertas. |

### Errores (qué pasó y qué hacer)
| Caso | Texto |
|---|---|
| Sin señal al publicar | No hay señal. Guardamos tu aviso y se subirá cuando abras la app con señal. |
| Falla al subir o al publicar | Tu aviso quedó guardado, pero no se pudo subir. Lo volvemos a intentar cuando abras la app. |
| Falla al cargar | No pudimos cargar los avisos. Revisa tu conexión y vuelve a intentar. |
| Sin señal, sin nada cargado | No hay señal. Los avisos se cargarán cuando vuelva. En el detalle: No hay señal. El aviso se cargará cuando vuelva. |
| Sin señal, con avisos en pantalla | No hay señal. Puede que falten avisos nuevos. |
| Falla al actualizar | No pudimos actualizar. |
| Falla al cargar un aviso | No pudimos cargar el aviso. Revisa tu conexión y vuelve a intentar. |
| Sin señal, con un aviso en pantalla | No hay señal. Puede que este aviso haya cambiado. |
| Permiso de ubicación bloqueado | El permiso de ubicación está desactivado. Actívalo en los ajustes o elige tu zona de la lista. |
| Ubicación del teléfono apagada | La ubicación del teléfono está apagada. Enciéndela o elige tu zona de la lista. |
| No se encontró la ubicación | No pudimos encontrar tu ubicación. Vuelve a intentar o elige tu zona de la lista. |
| No se ve un perro | No vemos un perro en la foto. ¿La subes igual? |
| Tope de avisos | Publicaste 10 avisos en la última hora. Espera un poco para publicar otro. |
| Aviso que ya no está | Este aviso ya no está disponible. |
| Enlace a un aviso mal escrito | No encontramos este aviso. Puede que el enlace esté incompleto o mal escrito. |
| Solicitud que no se pudo enviar | No pudimos enviar tu solicitud. Puede que el aviso ya esté cerrado. |
| Aceptar sin WhatsApp guardado | Agrega tu WhatsApp para poder aceptar. Solo lo verá la persona que aceptes. |

Junto a "No pudimos actualizar." va siempre el botón **Volver a intentar**. La paginación de Cerca usa el botón **Ver más**.

### Vi un perrito
Solo se envía con la app abierta: ningún texto promete envío en segundo plano.

| Caso | Texto | Acciones |
|---|---|---|
| Foto, antes del permiso | (tabla de Permisos) | Tomar foto · Elegir de la galería · Abrir ajustes |
| La foto falló | No pudimos usar la foto. Vuelve a intentar o elige otra. | |
| Foto elegida | | Tomar otra · Galería |
| Buscando posición | Buscando tu ubicación… | |
| Falta el lugar | Para publicar, indica dónde lo viste. | Mi ubicación · Elegir zona |
| Formulario | ¿Dónde lo viste? · ¿Cuándo? (Ahora · Hace 1 h · Hace 3 h · Ayer) · Señas (opcional) · Con collar · Sin collar · Nota (opcional) | Publicar avistamiento |
| No se pudo guardar en el teléfono | No pudimos guardar tu aviso en el teléfono. Libera espacio y vuelve a intentar. | |
| Salir sin publicar | ¿Salir sin publicar? Se pierde lo que cargaste. | Seguir aquí · Salir |
| Salir al corregir | ¿Salir sin guardar los cambios? Tu aviso queda como estaba. | Seguir aquí · Salir |
| Salir tras un guardado que falló (Editar) | ¿Salir sin guardar los cambios? Puede que una parte ya se haya guardado. Revisa tu aviso. | Seguir aquí · Salir |
| Descartar | ¿Descartar este aviso? Se borra de tu teléfono y no se publica. | Seguir aquí · Descartar |
| Descartar, si ya se intentó publicar | ¿Descartar este aviso? Se borra de tu teléfono. Si ya se había publicado, intentamos borrarlo también. | Seguir aquí · Descartar |
| Descartando | Descartando… | |
| Falta borrarlo, sin señal | Lo borraremos cuando abras la app con señal. | Volver a intentar |
| Falta borrarlo, con señal | Todavía no pudimos borrarlo. Lo volvemos a intentar cuando abras la app. | Volver a intentar |
| Intentado con otra sesión | Lo borramos de tu teléfono. Si ya se había publicado con tu sesión anterior, no podemos borrarlo. | Entendido |
| Enviando | Enviando tu aviso… | |
| Publicado | (Privacidad: Avistamiento publicado) | Volver a Cerca · Entendido |
| Pendiente sin intentar | Tienes un aviso sin enviar. | Enviar ahora · Descartar |
| Tope de la hora | Publicaste 10 avisos en la última hora. Tu aviso quedó guardado: se enviará cuando abras la app más tarde. | Enviar ahora · Descartar |
| La base lo rechaza | No pudimos publicar tu aviso. Revisa los datos y vuelve a publicarlo, o descártalo. | Corregir · Descartar |
| Cuenta suspendida (no se reintenta solo) | Tu cuenta está suspendida. Tu aviso quedó guardado, pero no se puede publicar. | Enviar ahora (no, si el teléfono ya la sabe suspendida) · Descartar |
| Ya hay uno pendiente | Primero envía o descarta este aviso: se guarda uno a la vez. | |
| Descartado uno que sí se publicó | Ese aviso ya se había publicado. Lo borramos. | Entendido |
| Registro local roto | No pudimos recuperar el aviso que quedó sin enviar. Créalo de nuevo. | Entendido |

### Perdí a mi perrito
Exige cuenta. No promete notificaciones, alertas, póster ni enlace: todavía no existen.

| Caso | Texto | Acciones |
|---|---|---|
| Entrada | Perdí a mi perrito | (Cerca y Mis avisos) |
| Revisando la cuenta, sin marca de cuenta en el teléfono | Revisando tu cuenta… | |
| Sin cuenta, si vuelve sin entrar | Para publicar a tu perrito perdido hace falta tu cuenta. Te mandamos un código al correo, sin contraseña. | Entrar con mi correo |
| Fotos | De 1 a 5. La primera es la portada. Para tomar una, te pedimos la cámara. | Elegir de la galería · Tomar foto · Poner primera · Quitar |
| Foto para el lector de pantalla | Foto {n} de {total}, portada / La foto {n} es ahora la portada. / Foto quitada. Quedan {n}. | |
| Preparando, "Publicar" desactivado | Preparando las fotos… (en "Vi un perrito": Preparando la foto…) | |
| El selector no pudo entregar las fotos | No pudimos usar esas fotos. Puede que alguna no esté en el teléfono: prueba con otras. | |
| Una foto de varias falló | No pudimos usar alguna de las fotos. Vuelve a elegirla. | |
| Formulario | Nombre de tu perrito (opcional) · ¿Dónde se perdió? · ¿Cuándo lo viste por última vez? (Hoy · Ayer · Hace 3 días · Hace 1 semana · Otra fecha) · Cómo es (opcional) · Señas (opcional) · Pregunta para verificar (opcional) | Publicar aviso |
| Ubicación, antes del permiso | Usamos tu ubicación para marcar dónde se perdió. Los demás solo ven una zona aproximada. | Mi ubicación · Elegir zona |
| Falta la foto | Agrega al menos una foto. | |
| Falta el lugar | Indica dónde lo viste por última vez. | |
| Falta la fecha | Indica cuándo lo viste por última vez. | |
| Fecha, ayuda | Día, mes y año. Por ejemplo: 09/12/2026. Con la fecha completa: el día de la semana y la fecha escrita. | |
| Fecha mal escrita | Escribe día, mes y año, como 09/12/2026. No puede ser una fecha futura ni anterior a 2020. | |
| Señas, ayuda | Lo ve cualquiera: no pongas tu teléfono ni tu dirección. | |
| Pregunta, ayuda | Sirve para saber si quien te escribe de verdad lo tiene. Por ejemplo: ¿Qué tiene en la oreja izquierda? Se ve en el aviso: no escribas la respuesta. | |
| Publicado | Listo. Se verá en unos 15 minutos. + Nunca pagues por adelantado para recuperar a tu perrito. | Volver a Cerca · Entendido |
| En cola, se siguió sin cuenta | Tu aviso quedó guardado. Para publicarlo hace falta tu cuenta. | Entrar con mi correo · Descartar |
| En cola, la sesión se cerró | Tu sesión se cerró. Entra de nuevo para enviar tu aviso. | Entrar de nuevo · Descartar |
| Seguir sin cuenta (en Mis avisos), con un perdido en cola | ¿Seguir sin cuenta? Este teléfono deja de recordar tu cuenta. Tu aviso de perrito perdido no se publica sin ella: queda guardado hasta que entres o lo descartes. | Seguir aquí · Seguir sin cuenta |

La cola, el descarte y la salida con cambios usan los textos de "Vi un perrito".

### Cuenta y perfil
| Caso | Texto | Acciones |
|---|---|---|
| Mis avisos, sin cuenta | Con una cuenta podrás publicar a tu perrito perdido y compartir tu WhatsApp solo con quien aceptes. Te mandamos un código al correo, sin contraseña. | Entrar con mi correo |
| Pedir el código | Te mandamos un código de 8 números a tu correo. No necesitas contraseña. | Enviarme el código |
| Escribir el código | Escribe el código que mandamos a {correo}. Si no llega, revisa el correo no deseado. | Entrar · Reenviar código · Cambiar correo |
| Espera para reenviar | Puedes pedir otro en {n} s. / Ya puedes pedir otro código. | |
| Código incompleto | Escribe los 8 números del código. | |
| Entró | Listo, entraste a tu cuenta. | |
| El correo ya se usó (título) | Ese correo ya se usó antes | Seguir aquí · Seguir con este correo |
| El correo ya se usó (detalle) | Puede que ya tengas una cuenta o que alguien haya pedido un código con él. Si sigues con este correo, los avisos que publicaste sin cuenta en este teléfono no pasan con él y ya no podrás cambiarlos ni borrarlos. Para conservarlos, usa otro correo. | |
| La sesión de la cuenta se cerró, con aviso en cola | Tu sesión se cerró. Entra de nuevo para enviar tu aviso. | Entrar de nuevo · Seguir sin cuenta · Descartar |
| La sesión de la cuenta se cerró, en Mis avisos | Tu sesión se cerró. Entra de nuevo para ver tu cuenta. | Entrar de nuevo · Seguir sin cuenta |
| Entrar con la sesión cerrada y un aviso en cola | Tu aviso sin enviar se publicará con la cuenta con la que entres. | |
| Seguir sin cuenta | ¿Seguir sin cuenta? Este teléfono deja de recordar tu cuenta. Si tienes un aviso sin enviar, se publica sin ella y no quedará en tus avisos. | Seguir aquí · Seguir sin cuenta |
| Cambiar de cuenta o salir con un aviso en cola | Primero envía o descarta tu aviso sin enviar. Después puedes cambiar de cuenta o cerrar sesión. | |
| La identidad cambió mientras esperaba el código | Pasó algo en este teléfono desde que pediste el código. Pide uno nuevo. | |
| WhatsApp, quién lo ve | Solo lo verá la persona que aceptes. | |
| WhatsApp, ayuda | Celular de Bolivia, 8 números. De otro país, empieza con +. Para borrarlo, deja el campo vacío. | |
| WhatsApp mal escrito | Escribe 8 números que empiecen en 6 o 7. De otro país, empieza con + y su código. | |
| Dato vacío | Sin agregar | |
| Perfil | Cargando tu perfil… · Guardamos tus datos. | Editar · Guardar |
| Perfil que no carga | No pudimos cargar tu perfil. Revisa tu conexión y vuelve a intentar. | Volver a intentar |
| Cuenta sin señal | No hay señal. Veremos tu cuenta cuando vuelva. | |
| Cerrar sesión | ¿Cerrar sesión? Este teléfono deja de mostrar tu cuenta. Tus avisos no se borran. Para volver a entrar te mandamos un código al correo. | Seguir aquí · Cerrar sesión |

Errores al entrar o guardar:

| Caso | Texto |
|---|---|
| Código equivocado o vencido | El código no es correcto o ya venció. Revísalo o pide otro. |
| Otro usuario registró el correo mientras tanto | No pudimos confirmar ese código. Pide otro con «Reenviar código». |
| No se puede leer la cola | No pudimos revisar si tienes un aviso sin enviar. Cierra la app, ábrela y vuelve a intentar. |
| Demasiados intentos | Hiciste muchos intentos. Espera unos minutos y vuelve a probar. |
| Límite de correos | Ya salió un correo hace poco o se llegó al límite. Espera unos minutos. |
| Correo mal escrito | Revisa el correo: falta algo o está mal escrito. |
| Sin señal | No hay señal. Vuelve a intentar cuando tengas señal. |
| Cualquier otra falla | No pudimos completar. Vuelve a intentar en un momento. |

Correo del código (`supabase/templates/codigo.html`): asunto **Tu código de Clarita al Rescate**; cuerpo: el código, "Escríbelo en la app. Vence en una hora." y "Si no lo pediste, ignora este correo." Sin enlaces.

El correo de "Reset password" es el mismo del código: pedirlo reemplaza el código de entrada y el nuevo tiene que llegar.

### Mis avisos y reunido
Cada aviso propio muestra foto, nombre, estado, "Visto hace X" y una sola frase de su situación. Activos primero. Vacíos, carga, error y falta de señal usan los textos de Cerca; el vacío, el de la tabla de Vacíos.

| Caso | Texto | Acciones |
|---|---|---|
| Lista, subtítulo | Tus avisos | Perdí a mi perrito |
| Perdido o en refugio recién publicado | Todavía no se ve. Se verá en menos de 15 minutos. | |
| Avistamiento o comunitario recién publicado | Todavía no se ve. Se verá en menos de 45 minutos: esperamos un rato para cuidar al perrito. | |
| Publicado | Publicado. Ya lo pueden ver. | |
| Foto en proceso | Publicado. La foto todavía se está procesando. | |
| Sin perro en ninguna foto | Publicado. No vemos un perro en la foto. | |
| Una foto rechazada | Publicado. Hay una foto que no pudimos usar. | |
| Cerrado | Lo cerraste. Nadie más lo ve. | Reabrir aviso |
| Reunido | (Reencuentro) Sin nombre: "¡Tu perrito volvió a casa!" (perdido) o "¡El perrito volvió a casa!" | |
| Oculto | Oculto por moderación: nadie más lo ve. No se puede editar, cerrar ni borrar. | |
| Foto sin procesar, lector de pantalla | {nombre}, la foto todavía no está lista | |
| Detalle propio | Tu aviso | Marcar como reunido · Editar aviso · Cerrar aviso · Reabrir aviso · Borrar aviso |
| Edición | Editar aviso (campos y ayudas como al publicar) · Guardamos los cambios. | Guardar |
| Marcar como reunido | ¿Marcar como reunido? Reunido es final: el aviso deja de verse y no se puede reabrir. | Seguir aquí · Sí, ya está en casa |
| Borrar | ¿Borrar este aviso? Se borra con sus fotos y no se puede recuperar. | Seguir aquí · Borrar |
| Hecho, lector de pantalla | Cerraste el aviso. / Reabriste el aviso. / Borraste el aviso. | |
| No está en la lista | Este aviso ya no está disponible. | Volver a Mis avisos |

Errores al cambiar un aviso:

| Caso | Texto |
|---|---|
| Tope de la hora al reabrir | Publicaste o reabriste 10 avisos en la última hora. Espera un poco y vuelve a intentar. |
| Dato inválido | Hay un dato que no se puede guardar. Revísalo y vuelve a intentar. |
| Ya estaba reunido | Este aviso ya está como reunido: no se puede cambiar su estado. |
| Sin permiso | No pudimos hacerlo. Puede que el aviso esté oculto o que tu sesión haya cambiado. Vuelve a intentar. |
| Cuenta suspendida | Tu cuenta está suspendida: no puedes hacer cambios. |
| No cambió nada | No pudimos hacerlo. Puede que el aviso ya no esté o que esté oculto. Revisa cómo quedó. |
| Sin señal y otras fallas | (los de Cuenta) |

### ¿Es él?
Solo para un perdido propio activo y ya visible. No promete avisar cuando aparezca uno.

| Caso | Texto | Acciones |
|---|---|---|
| En el aviso propio | | Perritos parecidos ({n}) |
| En la lista de Mis avisos | 1 perrito parecido. / {n} perritos parecidos. | |
| Lista y comparación | La app sugiere, tú decides. + Muy parecido / Parecido | |
| Sin candidatos | Nada parecido por ahora. | |
| Aviso que todavía no se ve o no está activo | Los perritos parecidos se ven cuando tu aviso está publicado y activo. | |
| Falla o sin señal | No pudimos cargar los perritos parecidos. Revisa tu conexión y vuelve a intentar. / No hay señal. Los perritos parecidos se cargarán cuando vuelva. | Volver a intentar |
| Comparación (título: ¿Es él?) | Tu perrito · El del aviso · Visto {hace}, {distancia} de donde se perdió. · Zona aproximada: {zona} · Es una zona aproximada, nunca el punto exacto. | Es él · No es · Ver el aviso |
| Fotos, lector de pantalla | Foto: {quién} / {quién}: la foto todavía no está lista | |
| Tras "No es" | Dijiste que no es. (lector: Dijiste que no es. Ahora ves otro perrito.) | Deshacer |
| Tras deshacer, lector de pantalla | Deshecho. | |
| Confirmado, en refugio | Dijiste que es él. | Pedir contacto · Deshacer |
| Confirmado, avistamiento | Dijiste que es él. Es un avistamiento: no se le puede pedir contacto. Busca por esa zona, pregunta a los vecinos y ve con alguien. | Ver el aviso · Deshacer |
| El candidato ya no está | Ese perrito ya no está disponible. Actualizamos la lista. | |

### Solicitud de contacto
No hay notificaciones: ningún texto las promete. El mensaje y la respuesta de otra persona se muestran como cita (enmarcados y entre comillas), nunca como enlace ni como texto de la app.

| Caso | Texto | Acciones |
|---|---|---|
| Sin cuenta, en el aviso | Para pedir contacto hace falta tu cuenta. | Pedir contacto |
| Aviso propio | | Ver mi aviso |
| Formulario, perdido (título: Solicitud de contacto) | Cuéntale a su familia dónde lo viste o si está contigo. | Enviar solicitud |
| Formulario, en refugio | Cuenta por qué crees que es tu perrito. | Enviar solicitud |
| Campos | Tu mensaje (Lo lee quien publicó el aviso. No pongas tu dirección.) · Pregunta de quien publicó · Tu respuesta | |
| Falta algo | Escribe tu mensaje. / Responde la pregunta para enviar. | |
| Antes de enviar | Si acepta, podrás escribirle por WhatsApp. La app todavía no avisa: mira la respuesta en este aviso o en Mis avisos. | |
| Enviada | Enviamos tu solicitud. | |
| Pendiente | Tu solicitud está pendiente. Todavía no la respondieron. (lista: Tu solicitud: pendiente.) | |
| Aceptada | Aceptaron tu solicitud. Ya puedes escribirle por WhatsApp. (lista: Tu solicitud: aceptada.) | Escribir por WhatsApp |
| No aceptada | No aceptaron tu solicitud. No se puede volver a pedir en este aviso. (lista: Tu solicitud: no aceptada.) | |
| El número ya no se entrega | Ya no se puede ver el número. Puede que el aviso esté cerrado o que ya no esté disponible. | |
| No se abre WhatsApp | No pudimos abrir WhatsApp. Vuelve a intentar. | |
| Sin señal, en el aviso | No hay señal. Podrás pedir contacto cuando vuelva. | |
| No se pudo saber si el aviso es propio | No pudimos revisar si este aviso es tuyo. Revisa tu conexión y vuelve a intentar. | Volver a intentar |
| En la lista, el aviso no cargó | No pudimos cargar el aviso. Revisa tu conexión y vuelve a intentar. | Volver a intentar |
| Lista propia en Mis avisos | Tus solicitudes de contacto | |
| Carga | Revisando las solicitudes… / No pudimos cargar las solicitudes de contacto. | Volver a intentar |
| Recibidas, en el aviso propio | Solicitudes de contacto · Nadie te escribió todavía. · Solicitud {n} · {hace} · Lo que escribió · Su respuesta a tu pregunta | Aceptar · No aceptar |
| En la lista de Mis avisos | 1 solicitud de contacto sin responder. / {n} solicitudes de contacto sin responder. | |
| Antes de aceptar (título: ¿Aceptar la solicitud {n}?) | (Privacidad: al aceptar un contacto) + Lo que escribió · Su respuesta a tu pregunta + anti-estafa | Seguir aquí · Aceptar |
| Antes de no aceptar (título: ¿No aceptar la solicitud {n}?) | Esta persona no verá tu WhatsApp y no podrá volver a pedirlo en este aviso. + Lo que escribió · Su respuesta a tu pregunta | Seguir aquí · No aceptar |
| Respondida | Aceptaste. Puede ver tu WhatsApp y escribirte. / No aceptada. | |
| Mensaje sin nada que leer | No escribió nada legible. | |
| Se perdió la respuesta al aceptar | No nos llegó la respuesta: no sabemos si quedó aceptada. Desliza hacia abajo para ver cómo quedó. | |
| Se perdió la respuesta al no aceptar | No nos llegó la respuesta: no sabemos si quedó como no aceptada. Desliza hacia abajo para ver cómo quedó. | |
| Sin WhatsApp guardado | (Errores: Aceptar sin WhatsApp guardado) | Agregar mi WhatsApp |
| Aviso cerrado u oculto | Para responder, el aviso tiene que estar activo. / El aviso está oculto por moderación: no se puede responder. | |
| No se pudo responder | No pudimos responder. Puede que la solicitud ya esté respondida o que el aviso esté oculto. | |

Errores al enviar (sin señal y otras fallas, los de Cuenta):

| Caso | Texto |
|---|---|
| 5 solicitudes en la última hora | Enviaste 5 solicitudes de contacto en la última hora. Vuelve a probar más tarde. |
| Cuenta suspendida | Tu cuenta está suspendida: no puedes pedir contacto. |
| Ya había pedido | Ya pediste contacto en este aviso. |
| La base no la acepta | (Errores: Solicitud que no se pudo enviar) |

### Cuenta suspendida
Sin reintentos, sin culpa y sin sesión sin cuenta.

| Caso | Texto | Acciones |
|---|---|---|
| Mis avisos | Tu cuenta está suspendida. No puedes publicar ni pedir contacto. | Cerrar sesión |
| Antes de salir (título: ¿Cerrar sesión?) | Este teléfono deja de mostrar tu cuenta. Mientras esté suspendida no podrás volver a entrar. | Seguir aquí · Cerrar sesión |
| Intentar entrar | Esta cuenta está suspendida: no se puede entrar. | |
| Aviso en cola | (Cola: cuenta suspendida) | Descartar |

### Atribución
En la hoja de zonas, como enlace a openstreetmap.org/copyright: **Zonas: © colaboradores de OpenStreetMap**

### Privacidad y contacto
- Al publicar: **Los demás ven una zona aproximada, nunca el punto exacto.**
- En el detalle de un aviso: **Es una zona aproximada, nunca el punto exacto.**
- Avistamiento publicado: **Listo. Se verá en unos 45 minutos: esperamos un rato para cuidar al perrito.**
- Perdido o en refugio publicado: **Listo. Se verá en unos 15 minutos.**
- Al aceptar un contacto: **Vas a compartir tu WhatsApp {número} con esta persona. Podrá guardarlo aunque cierres el aviso; la app dejará de mostrárselo.**
- Pregunta de verificación: **Pregunta algo que solo sabría quien tiene a tu perrito. No escribas la respuesta en el aviso.**

### Anti-estafa (visible al pedir, responder y aceptar un contacto)
- **Nunca pagues por adelantado para recuperar a tu perrito.**
- **Pide una foto o un video de ahora antes de encontrarte.**
- **Encuéntrense en un lugar público y ve con alguien.**
- En avisos "En refugio": **Si te piden plata para devolverlo, denuncia el aviso.** (Todavía no se muestra: denunciar no existe.)

### Notificaciones
| Caso | Título | Cuerpo |
|---|---|---|
| Candidato para un perdido | Un perrito parecido a {nombre} | Lo vieron a {distancia}. Míralo y dinos si es él. |
| Varios candidatos | {n} perritos parecidos a {nombre} | Míralos y dinos si alguno es él. |
| Aviso nuevo en la zona | Nuevo aviso en tu zona | {estado}, a {distancia}. |
| Solicitud recibida | Alguien quiere contactarte por {nombre} | Lee su mensaje antes de aceptar. |
| Solicitud aceptada | Aceptaron tu solicitud | Ya puedes escribirle por WhatsApp. |

Sin "hace 20 min": un avistamiento se publica con 30 a 45 minutos de retraso (ADR-0006, CLA-22). Si el perro no tiene nombre: "tu perrito". El mensaje de una solicitud nunca va en la notificación: se ve en la pantalla bloqueada y puede ser una estafa.

### Similitud
**Muy parecido** · **Parecido**. Nunca un porcentaje. Siempre junto a: **La app sugiere, tú decides.**

### Reencuentro
**¡{nombre} volvió a casa!** Es la única frase con exclamación.
