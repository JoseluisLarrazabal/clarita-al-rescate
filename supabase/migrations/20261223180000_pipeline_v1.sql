-- Pipeline de fotos y coincidencias (CLA-46 a CLA-49). Decisiones: docs/plan-pipeline-v1.md.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
create extension if not exists supabase_vault with schema vault;

-- Toma fotos listas. El intento y la próxima fecha se anotan ANTES de procesar: si la función muere,
-- el reintento ya está programado. skip locked: dos llamadas a la vez no toman la misma foto.
create function public.claim_photos(n integer) returns table (id uuid, storage_path text)
language sql security definer set search_path = '' as $$
  with due as materialized (
    select p.id from public.report_photos p join public.reports r on r.id = p.report_id
    where p.process_status in ('pending', 'failed') and p.attempts < 5 and p.next_attempt_at <= now()
      and private.is_public(r.status, r.hidden_at, r.public_after)
    order by p.next_attempt_at, p.id
    limit n
    for update of p skip locked)
  update public.report_photos p
  set attempts = p.attempts + 1,
    next_attempt_at = now() + (array[1, 5, 15, 60, 240])[p.attempts + 1] * interval '1 minute'
  from due where p.id = due.id
  returning p.id, p.storage_path $$;

-- Los 10 mejores pares perdido ↔ visto/acogido de un aviso. Filtros duros y después orden exacto, sin
-- índice HNSW (con filtros devuelve de menos). Toda distancia usa public_location. Pesos sin calibrar.
create function private.match_reports(rid uuid)
returns table (lost_report_id uuid, other_report_id uuid, score real)
language sql stable security definer set search_path = '' as $$
  select c.lost_id, c.other_id, c.points from (
    select case when me.kind = 'lost' then me.id else r.id end as lost_id,
      case when me.kind = 'lost' then r.id else me.id end as other_id,
      (0.7 * max(1 - (mp.embedding operator(extensions.<=>) op.embedding))
        + 0.2 * exp(-extensions.st_distance(me.public_location, r.public_location) / 2000)
        + 0.1 * exp(-abs(extract(epoch from me.seen_at - r.seen_at))::float8 / (14 * 86400)))::real as points,
      r.status, r.hidden_at, r.public_after
    from public.reports me
    join public.reports r on extensions.st_dwithin(r.public_location, me.public_location, 10000)
    join public.report_photos mp on mp.report_id = me.id and mp.process_status = 'done'
    join public.report_photos op
      on op.report_id = r.id and op.process_status = 'done' and op.model_version = mp.model_version
    where me.id = rid
      and private.is_public(me.status, me.hidden_at, me.public_after)
      and r.status = 'active' and r.hidden_at is null
      and r.author_id <> me.author_id
      and (me.kind = 'lost' and r.kind in ('sighted', 'sheltered')
        or r.kind = 'lost' and me.kind in ('sighted', 'sheltered'))
      and abs(extract(epoch from me.seen_at - r.seen_at)) <= 60 * 86400
      -- El avistamiento no es anterior a la pérdida por más de 1 día (la fecha del dueño puede fallar).
      and case when me.kind = 'lost' then r.seen_at - me.seen_at else me.seen_at - r.seen_at end >= interval '-1 day'
    group by me.id, r.id
    order by points desc, lost_id, other_id
    offset 0) c
  -- is_public no se puede inlinear y por fila cuesta más que todo lo demás junto: se aplica al final,
  -- sobre los candidatos ya ordenados, hasta juntar 10.
  where private.is_public(c.status, c.hidden_at, c.public_after)
  limit 10 $$;

create function private.create_matches(rid uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.matches (lost_report_id, other_report_id, score)
  select * from private.match_reports(rid)
  on conflict (lost_report_id, other_report_id) do nothing $$;

-- Guarda el resultado y crea coincidencias en una transacción. false = la fila ya no está o ya no
-- espera proceso: quien llama borra la derivada que subió.
create function public.complete_photo(
  photo_id uuid, public_path text, bbox real[], embedding extensions.vector, model_version text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare rid uuid;
begin
  -- Primero el aviso y después la foto, el mismo orden que el borrado en cascada: sin deadlock.
  select r.id into rid from public.reports r join public.report_photos p on p.report_id = r.id
  where p.id = complete_photo.photo_id for key share of r;
  -- Un completado a la vez hasta el commit. Sin esto, un perdido y un avistamiento procesados a la vez
  -- no se ven entre sí (READ COMMITTED) y la coincidencia se pierde para siempre.
  perform pg_advisory_xact_lock(hashtextextended('clarita/complete_photo', 0));
  update public.report_photos p
  set public_path = complete_photo.public_path, bbox = complete_photo.bbox, embedding = complete_photo.embedding,
    model_version = complete_photo.model_version, process_status = 'done'
  where p.id = complete_photo.photo_id and p.process_status in ('pending', 'failed');
  if not found then
    return false;
  end if;
  perform private.create_matches(rid);
  return true;
end $$;

-- Qué borrar de Storage (docs/plan-storage-v1.md). Solo lista: la función borra por la API de Storage,
-- nunca con SQL. Una entrada de la cola se quita cuando sus archivos ya no están.
create function public.storage_cleanup() returns table (bucket_id text, name text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  delete from public.storage_deletions d
  where not exists (select 1 from storage.objects o where o.bucket_id = 'originals' and o.name = d.storage_path
      and not exists (select 1 from public.report_photos p where p.storage_path = o.name))
    and not exists (select 1 from storage.objects o where o.bucket_id = 'photos' and o.name = d.public_path
      and not exists (select 1 from public.report_photos p where p.public_path = o.name));
  return query
    -- Originales: en cola, o de más de 24 h sin fila que todavía los espere.
    select o.bucket_id, o.name from storage.objects o
    where o.bucket_id = 'originals'
      and not exists (select 1 from public.report_photos p
        where p.storage_path = o.name and p.process_status in ('pending', 'failed'))
      and (o.created_at < now() - interval '24 hours'
        or exists (select 1 from public.storage_deletions d where d.storage_path = o.name)
          and not exists (select 1 from public.report_photos p where p.storage_path = o.name))
    union all
    -- Derivadas sin fila: nunca las citadas en una denuncia (evidencia). La hora de margen protege la
    -- que se acaba de subir y todavía no pasó por complete_photo.
    select o.bucket_id, o.name from storage.objects o
    where o.bucket_id = 'photos'
      and not exists (select 1 from public.report_photos p where p.public_path = o.name)
      and not exists (select 1 from public.flags f where f.target_snapshot -> 'photos' ? o.name)
      and (o.created_at < now() - interval '1 hour'
        or exists (select 1 from public.storage_deletions d where d.public_path = o.name))
    limit 1000;
end $$;

-- pg_cron + pg_net. URL y secreto en Vault; si faltan, no se llama a nadie.
create function private.call_process_photo(query text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare base text; secret text;
begin
  select decrypted_secret into base from vault.decrypted_secrets where name = 'process_photo_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'process_photo_secret';
  if base is null or secret is null then
    return;
  end if;
  perform net.http_post(url := base || query, timeout_milliseconds := 150000,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || secret));
end $$;

create function private.process_photos_tick() returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- La función murió en el 5.º intento: nadie más la va a tomar.
  update public.report_photos set process_status = 'failed'
  where process_status = 'pending' and attempts >= 5 and next_attempt_at <= now();
  if exists (select 1 from public.report_photos p join public.reports r on r.id = p.report_id
      where p.process_status in ('pending', 'failed') and p.attempts < 5 and p.next_attempt_at <= now()
        and private.is_public(r.status, r.hidden_at, r.public_after)) then
    perform private.call_process_photo();
  end if;
end $$;

revoke all on function public.claim_photos(integer),
  public.complete_photo(uuid, text, real[], extensions.vector, text), public.storage_cleanup(),
  private.match_reports(uuid), private.create_matches(uuid), private.call_process_photo(text),
  private.process_photos_tick() from public, anon, authenticated;
grant execute on function public.claim_photos(integer),
  public.complete_photo(uuid, text, real[], extensions.vector, text), public.storage_cleanup() to service_role;

select cron.schedule('process-photos', '* * * * *', 'select private.process_photos_tick()');
-- pg_cron no limpia su historial: con un trabajo por minuto llenaría la base free.
select cron.schedule('storage-cleanup', '23 * * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days';
    select private.call_process_photo('?task=cleanup')$$);
