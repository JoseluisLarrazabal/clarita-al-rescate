# ADR-0006 — Privacidad y anti-abuso desde el MVP

- Estado: aceptado · 2026-12-09
- Contexto: un mapa preciso de perros callejeros sirve también a quien envenena o roba perros. Existe la estafa "encontré a tu perro, paga el rescate". Las fotos de calle incluyen personas y placas. Las sesiones anónimas invitan al spam.
- Decisión:
  - Ubicación pública **aproximada (~300 m)**; la exacta solo la ve el autor. Avistamientos con **retraso público** configurable (inicial 30 min).
  - Teléfono **nunca público**. Contacto = solicitud dentro de la app; el dueño puede exigir respuesta a una **pregunta de verificación** (una seña que solo él conoce) antes de compartir su WhatsApp.
  - EXIF borrado en el pipeline. Difuminado de caras y placas: Should (M3).
  - Rate limit por usuario, dispositivo e IP en publicación, búsqueda y solicitudes de contacto. Rechazo automático de fotos sin perro.
  - Reportes de usuarios con ocultamiento automático por umbral y cola de moderación humana.
  - Estado "comunitario" para perros de barrio que no están perdidos.
  - Copys anti-estafa en contacto y detalle.
  - Borrado de cuenta y datos (requisito de stores).
- Consecuencias: más fricción al contactar; se mide en el embudo (M4) y se ajusta.
- Pendiente: sin revisión legal de la normativa boliviana de datos personales.
