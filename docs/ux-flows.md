# Flujos UX

Principios: una foto basta · una acción primaria por pantalla, abajo · sin registro para ayudar · la app sugiere, la persona decide · nunca exponer al dueño ni al perro.

## Mapa de navegación
Tabs: **Cerca** (lista/mapa) · **Buscar con foto** · **Mis avisos** · **Alertas**. Botón flotante primario: **Vi un perrito**. "Perdí a mi perrito" desde Cerca y Mis avisos.

## F1 — Vi un perrito (avistador, sin cuenta)
1. Tap "Vi un perrito" → cámara directa (permiso explicado antes del prompt del sistema).
2. Foto → recorte sugerido sobre el perro. Si no hay perro: "No vemos un perro en la foto. ¿La subes igual?" (avisa, no bloquea: ADR-0003).
3. Ubicación detectada (barrio + calle aproximada), editable con mapa.
4. Tres grupos de chips de 1 tap: tamaño · color · ¿collar?. Opcional: nota corta, "parece herido".
5. "Publicar avistamiento" → confirmación + candidatos de perdidos parecidos si existen + "Compartir por WhatsApp".
Meta: < 30 s mediana. Sin red: se guarda y se sube después.

## F2 — Perdí a mi perrito (dueño, cuenta requerida)
1. Login (Google / Apple / email); la sesión anónima se convierte.
2. 1–5 fotos (galería), nombre, señas, sexo, tamaño, colores, collar.
3. Última vez visto: lugar en mapa (se publica aproximado) + fecha/hora.
4. Pregunta de verificación opcional (p. ej. "¿qué tiene en la oreja izquierda?").
5. Publicar → candidatos inmediatos + activar alerta de zona (radio sugerido 3 km) + compartir link/póster.

## F3 — Buscar con foto
1. Subir o tomar foto → filtros: radio (1/3/5/10 km), desde cuándo.
2. Lista top-k: foto, "Muy parecido" / "Parecido", distancia, hace X, estado.
3. Tap → comparar lado a lado → "Es él" / "No es". Copy: "La app sugiere, tú decides."
4. "Es él" → solicitud de contacto (F5). "No es" → se oculta y alimenta el dataset.

## F4 — Alerta
Push: "Un perrito parecido a Toby. Lo vieron a 1,2 km." (sin hora: el avistamiento se publica con 30 a 45 min de retraso) → detalle comparado → "Es él" / "No es". Límite diario por zona para evitar fatiga.

## F5 — Contacto verificado
1. Solicitante escribe mensaje + responde la pregunta de verificación (si existe).
2. Dueño recibe push → ve respuesta → Aceptar (comparte WhatsApp, abre `wa.me`) o Rechazar.
3. Copy anti-estafa visible: "Nunca pagues por adelantado para recuperar a tu perrito."

## F6 — Reencuentro
"Marcar como reunido" → cierra aviso y matches → OG cambia a "¡Reunido!" → historia opcional con foto.

## Estados y vacíos clave
- Cerca vacío: "Todavía no hay avisos cerca. Si ves un perrito, sé la primera persona en ayudar."
- Procesando foto: skeleton + "Buscando perritos parecidos…" (nunca bloquea publicar).
- Sin candidatos: "Nada parecido por ahora. Te avisamos si aparece."
- Sin permisos de ubicación: elegir barrio manualmente.
- Error de subida: reintento automático + "Se subirá cuando abras la app con señal".

Textos definitivos: [`brand.md`](brand.md), sección Microcopy.
