-- Extensiones que exige la arquitectura (ADR-0002). Sin tablas: eso es CLA-21.
create extension if not exists postgis with schema extensions;
create extension if not exists vector with schema extensions;
