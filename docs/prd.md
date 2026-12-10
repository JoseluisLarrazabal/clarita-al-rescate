# PRD — Clarita al Rescate (MVP piloto Cochabamba)

## Problema
En Cochabamba los avisos de perros perdidos viven en grupos de Facebook y cadenas de WhatsApp: se pierden en el scroll, no se cruzan con los avistamientos de la calle y no hay forma de buscar "¿alguien vio a este perro?" con una foto.

## Usuarios
- **Avistador:** ve un perro suelto o en problemas. Quiere ayudar en segundos, sin registrarse.
- **Dueño:** perdió a su perro. Urgencia alta, ansiedad, dispuesto a hacer mucho. Necesita alcance y señales confiables.
- **Buscador / voluntario / refugio:** tiene un perro rescatado o ve uno en la calle y quiere encontrar al dueño.

## Propuesta de valor
"Una foto basta." El avistador publica en < 30 s; la app cruza cada foto con los avisos cercanos y avisa al dueño cuando aparece un perro parecido.

## Alcance MVP (Must)
Publicar avistamiento · publicar perdido · buscar con foto · lista y mapa cercanos · detalle · "¿Es él?" · solicitud de contacto con verificación · marcar reunido · push por match y por zona · moderación básica · link público por aviso con OG + póster · privacidad (ubicación aproximada, retraso, sin teléfono público).

Fuera del MVP: ver [`mvp-prioritization.md`](mvp-prioritization.md).

## Métricas
- **Norte:** reencuentros confirmados por mes.
- **Leading:** % de avisos `lost` con ≥1 candidato marcado "Es él" en 72 h · mediana del tiempo para publicar un avistamiento (meta < 30 s) · avistamientos por semana en la zona piloto · % de solicitudes de contacto aceptadas.
- **Salud:** % de fotos rechazadas · reportes de abuso por 100 avisos · crash-free sessions ≥ 99,5 %.

## Supuestos a validar
1. Los embeddings preentrenados ordenan bien a criollos de calle (gate M0).
2. La gente publica avistamientos si cuesta < 30 s y sin registro.
3. Los dueños aceptan la fricción de la verificación a cambio de seguridad.
4. Refugios y grupos locales siembran suficiente densidad (≥ 150 avisos antes de abrir).

## Riesgos
Arranque en frío · abuso (spam, estafas, uso del mapa para dañar perros) · Recall insuficiente · costo de stores y hosting · normativa de datos (sin revisión legal).
