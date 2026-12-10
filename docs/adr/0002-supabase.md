# ADR-0002 — Supabase como backend

- Estado: aceptado · 2026-12-09 (validado en council)
- Contexto: geo (radio, cercanía), vectores (similitud), auth con sesión anónima, storage de fotos, RLS, presupuesto mínimo.
- Decisión: Supabase. Postgres + PostGIS + pgvector (índice HNSW), Auth (anónima para avistar; email/Google/Apple para publicar perdido y contactar), Storage, Edge Functions, pg_cron.
- Alternativas: Firebase (sin geo ni vectores nativos de calidad); backend propio (costo operativo).
- Consecuencias: RLS en todas las tablas y tests de políticas obligatorios; service-role solo en Edge Functions; plan **Free** (ADR-0007, decisión del CTO 2026-12-10): la pausa por inactividad la vigila el CTO (sin keepalive); `pg_dump` semanal propio porque el free tier no tiene backups.
- Revertir: es Postgres estándar; migraciones versionadas portables. Auth y Storage son la parte con lock-in.
