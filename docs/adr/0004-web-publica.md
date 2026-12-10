# ADR-0004 — Web pública: Edge Function con HTML + OG (Next.js pospuesto)

- Estado: aceptado · 2026-12-09 (cambiado en council; antes: Next.js en Vercel)
- Contexto: el canal real en Bolivia es WhatsApp y Facebook. Cada aviso necesita un link con vista previa (OG). Los scrapers no ejecutan JS, así que Expo Router web en modo cliente no sirve.
- Decisión: Edge Function `share` en Supabase que responde `/a/{id}` con HTML mínimo, meta OG, estado vivo del aviso y enlaces a la app / stores. La imagen OG se genera por aviso y su URL incluye el estado (`?v=<status>-<updated_at>`) para no circular un "PERDIDO" viejo. Landing y legales como páginas estáticas (mismo hosting o GitHub Pages).
- Alternativas: Next.js en Vercel (más capacidad SEO, un servicio más); Expo Router web con output de servidor (menos maduro para OG).
- Consecuencias: un servicio menos en el MVP. Si el tráfico web o SEO lo justifica, Next.js entra en post-MVP reusando la misma URL.
- Revertir: cambiar el destino de `/a/{id}` a otro renderer; la URL pública no cambia.
