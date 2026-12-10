# Council 2026-12-09 — stack y enfoque de ML

Formato: 4 voces (Arquitecto = chairman; Escéptico y Pragmático en Sonnet; Crítico en Opus), cada una con contexto limpio. Opiniones de conocimiento general, **sin verificación con datos ni precios actuales**.

## Posiciones
- **Arquitecto (inicial):** Supabase + Expo + servicio Python de visión + Next.js para páginas públicas. DINOv2. Riesgo: arranque en frío.
- **Escéptico:** sobreingeniería para 1 dev. Supabase sí; visión como endpoint serverless; nada de Next.js (Edge Function con HTML + OG basta). Eval de refugio no representa fotos de calle. Disiente: web/PWA primero y posponer Expo y la cuenta Apple.
- **Pragmático:** Supabase sí, pagar Pro antes de lanzar (el free tier se pausa y no tiene backups). Visión en contenedor scale-to-zero. Expo Router web no sirve OG por aviso (render en cliente): mínimo una Edge Function con HTML. Blur de caras puede esperar.
- **Crítico:** el stack se sostiene; fallan la evaluación optimista y la falta de defensas. Pares de contextos distintos, galería con distractores, baseline MegaDescriptor, `model_version`. Inferencia asíncrona. Riesgos: estafa "encontré a tu perro", mapa preciso usado para envenenar o robar perros, caché OG con estado viejo, perros comunitarios que meten ruido.

## Veredicto
- **Consenso:** Supabase sí. Visión asíncrona, fuera del camino crítico. El riesgo mayor es de producto (arranque en frío, abuso), no de stack.
- **Disenso más fuerte:** Escéptico — PWA primero en vez de Expo. **No se adopta:** el CTO eligió Expo (2026-12-09) por cámara, GPS y push. Queda registrado; se revisa si M4 muestra que el canal real es solo WhatsApp/web.
- **Cambios al plan aprobado (2 voces contra la posición inicial = señal real):**
  1. **Web pública MVP = Supabase Edge Function `share`** (HTML + OG por aviso, imagen OG versionada por estado) + landing y legales estáticos. Next.js pasa a post-MVP. (ADR-0004)
  2. **M0 compara DINOv2, MegaDescriptor y CLIP** sobre un eval realista: fotos de calle, pares de días/contextos distintos, galería con distractores, filtros geo/tiempo. Gate sobre el subconjunto de calle. (ADR-0003)
  3. **`model_version` en cada embedding**; cambiar de modelo = re-embeber.
  4. **Hosting de visión se decide tras el spike** (contenedor scale-to-zero: Cloud Run o Modal). (ADR-0003)
  5. **Seguridad de producto en MVP:** ubicación aproximada + retraso público en avistamientos; contacto por solicitud en la app con pregunta de verificación (el teléfono solo se comparte si el dueño acepta); rate limit en sesiones anónimas; estado "comunitario"; copys anti-estafa. (ADR-0006)
  6. ~~Supabase Pro antes del piloto público~~ — **descartado por el CTO (2026-12-10): solo free tiers** (ADR-0007). Mitigación: backups propios; la pausa por inactividad la vigila el CTO.

Aprobación: pendiente de revisión del CTO al cierre de esta iteración.
