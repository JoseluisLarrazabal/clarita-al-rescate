-- Lo que le falta a la base para las pantallas. Decisiones: docs/plan-app-m2.md.
-- Errores que la app distingue (SQLSTATE, en `code`): KR001 tope por hora, KR002 falta cuenta,
-- KR003 foto inválida, KR004 datos inválidos, KR005 un aviso reunido no se reabre.

alter table public.reports
  add column client_ref uuid,
  add column closed_at timestamptz, -- la pone la base al salir de `active`; null si está activo
  add constraint reports_author_id_client_ref_key unique (author_id, client_ref);
drop index public.reports_author_id_idx; -- lo cubre el unique anterior
grant insert (client_ref) on public.reports to authenticated;

-- "¿Se vio un perro?" en Mis avisos: bbox null con la foto `done`. La política ya limita a lo propio.
grant select (bbox) on public.report_photos to authenticated;

create or replace function private.take_report_slot() returns void
language plpgsql security definer set search_path = '' as $$
declare used integer;
begin
  insert into private.report_quota as q (user_id, recent) values (auth.uid(), array[now()])
  on conflict (user_id) do update
    set recent = array(select t from unnest(q.recent) t where t > now() - interval '1 hour') || now()
  returning cardinality(q.recent) into used;
  if used > 10 then
    raise exception 'too many reports' using errcode = 'KR001';
  end if;
end $$;

create or replace function public.reports_before_write() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      perform private.take_report_slot();
    end if;
    new.created_at := now();
    new.public_after := new.created_at
      + case when new.kind in ('sighted', 'community') then interval '30 minutes' else interval '0' end;
    new.closed_at := case when new.status <> 'active' then coalesce(new.closed_at, now()) end;
  else
    if new.created_at is distinct from old.created_at then
      raise exception 'reports.created_at is immutable';
    end if;
    if new.public_after is distinct from old.public_after then
      raise exception 'reports.public_after is immutable';
    end if;
    if new.kind is distinct from old.kind then
      raise exception 'reports.kind is immutable';
    end if;
    -- Compara el EWKB: el = de geography no es de igualdad exacta.
    if new.location::text is distinct from old.location::text then
      raise exception 'reports.location is immutable';
    end if;
    if new.status is distinct from old.status then
      if old.status = 'reunited' then
        raise exception 'reunited is final' using errcode = 'KR005';
      end if;
      -- Reabrir recalcula coincidencias bajo un candado global: gasta un cupo de la hora, como publicar.
      if new.status = 'active' and auth.uid() is not null then
        perform private.take_report_slot();
      end if;
      new.closed_at := case when new.status <> 'active' then now() end;
    else
      new.closed_at := old.closed_at;
    end if;
  end if;
  new.seen_at := least(new.seen_at, now()); -- un reloj adelantado no debe impedir el aviso
  return new;
end $$;

-- Publicar ----------------------------------------------------------------------------------------
-- security invoker: valen los grants, las políticas y el tope de siempre. Por eso el insert directo en
-- `reports` sigue permitido (la función lo necesita) y no permite nada que esta no permita.
create function public.publish_report(
  client_ref uuid, kind public.report_kind, lat double precision, lng double precision, seen_at timestamptz,
  photo_paths text[], name text default null, description text default null,
  verification_question text default null, size public.dog_size default null, sex public.dog_sex default null,
  colors public.dog_color[] default null, has_collar boolean default null, breed_guess text default null)
returns uuid language plpgsql security invoker set search_path = '' as $$
#variable_conflict use_column
declare rid uuid;
begin
  -- Dos llamadas a la vez con el mismo client_ref: la segunda espera y encuentra el aviso, sin gastar
  -- cupo. Va antes de validar: al reintentar, los originales ya pueden estar procesados y borrados.
  perform pg_advisory_xact_lock(hashtextextended(
    'clarita/publish/' || auth.uid()::text || '/' || publish_report.client_ref::text, 0));
  select r.id into rid from public.reports r
  where r.author_id = auth.uid() and r.client_ref = publish_report.client_ref;
  if found then
    return rid;
  end if;

  if publish_report.client_ref is null or publish_report.kind is null or publish_report.seen_at is null
    or publish_report.lat is null or not publish_report.lat between -90 and 90
    or publish_report.lng is null or not publish_report.lng between -180 and 180 then
    raise exception 'invalid data' using errcode = 'KR004';
  end if;
  if publish_report.kind <> 'sighted' and not private.is_account() then
    raise exception 'account required' using errcode = 'KR002';
  end if;
  if coalesce(cardinality(publish_report.photo_paths), 0) not between 1 and 5 then
    raise exception 'invalid photo' using errcode = 'KR003';
  end if;

  begin
    insert into public.reports (client_ref, kind, name, description, verification_question, location, seen_at)
    values (publish_report.client_ref, publish_report.kind, publish_report.name, publish_report.description,
      publish_report.verification_question,
      extensions.st_setsrid(extensions.st_makepoint(publish_report.lng, publish_report.lat), 4326)::extensions.geography,
      publish_report.seen_at)
    returning id into rid;
    insert into public.report_attributes (report_id, size, sex, colors, has_collar, breed_guess)
    values (rid, publish_report.size, coalesce(publish_report.sex, 'unknown'), coalesce(publish_report.colors, '{}'),
      publish_report.has_collar, publish_report.breed_guess);
  exception when check_violation or not_null_violation then
    raise exception 'invalid data' using errcode = 'KR004', detail = sqlerrm;
  end;

  -- Ajena, sin subir, ya usada o repetida: la política o el unique de report_photos la rechazan.
  begin
    insert into public.report_photos (report_id, position, storage_path)
    select rid, p.n - 1, p.path from unnest(publish_report.photo_paths) with ordinality p (path, n);
  exception when insufficient_privilege or unique_violation or not_null_violation then
    raise exception 'invalid photo' using errcode = 'KR003', detail = sqlerrm;
  end;
  return rid;
end $$;

-- Buscar ------------------------------------------------------------------------------------------
-- Un parámetro más es otra función: se borra la anterior para que las llamadas por nombre no sean ambiguas.
drop function public.search_reports(double precision, double precision, integer, public.report_kind[], integer, integer);

create function public.search_reports(
  center_lat double precision, center_lng double precision, radius_m integer,
  kinds public.report_kind[] default null, max integer default 50, skip integer default 0,
  seen_since timestamptz default null)
returns table (
  id uuid, kind public.report_kind, name text, description text, verification_question text,
  lat double precision, lng double precision, seen_at timestamptz, published_at timestamptz,
  size public.dog_size, sex public.dog_sex, colors public.dog_color[], has_collar boolean,
  breed_guess text, photo_path text, distance_m double precision)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare c extensions.geography;
begin
  if center_lat is null or center_lat < -90 or center_lat > 90 then raise exception 'invalid center_lat' using errcode = '22023'; end if;
  if center_lng is null or center_lng < -180 or center_lng > 180 then raise exception 'invalid center_lng' using errcode = '22023'; end if;
  if radius_m is null or radius_m < 500 or radius_m > 20000 then raise exception 'invalid radius_m' using errcode = '22023'; end if;
  if cardinality(kinds) > 4 then raise exception 'invalid kinds' using errcode = '22023'; end if;
  if max is null or max < 1 or max > 100 then raise exception 'invalid max' using errcode = '22023'; end if;
  if skip is null or skip < 0 or skip > 1000 then raise exception 'invalid skip' using errcode = '22023'; end if;
  if seen_since < timestamptz '2020-01-01 00:00:00+00' or seen_since > now() + interval '1 day' then
    raise exception 'invalid seen_since' using errcode = '22023';
  end if;
  c := extensions.st_setsrid(extensions.st_makepoint(center_lng, center_lat), 4326)::extensions.geography;
  return query
    select r.id, r.kind, r.name, r.description, r.verification_question,
      extensions.st_y(r.public_location::extensions.geometry), extensions.st_x(r.public_location::extensions.geometry),
      private.bin15(r.seen_at), private.bin15(r.public_after) + interval '15 minutes',
      a.size, a.sex, a.colors, a.has_collar, a.breed_guess,
      (select p.public_path from public.report_photos p
        where p.report_id = r.id and p.process_status = 'done' order by p.position limit 1),
      r.public_location operator(extensions.<->) c
    from public.reports r left join public.report_attributes a on a.report_id = r.id
    -- La misma regla que private.is_public, en línea (como en match_reports): la función no se puede
    -- inlinear y costaba más que la consulta. Si cambia la regla, cambia aquí.
    where r.status = 'active' and r.hidden_at is null and r.public_after < (select private.bin15(now()))
      and extensions.st_dwithin(r.public_location, c, radius_m)
      and (kinds is null or r.kind = any (kinds))
      -- Contra la fecha redondeada, la que ya es pública: con la exacta, afinando el filtro se deduce.
      and (seen_since is null
        or date_bin('15 minutes', r.seen_at, timestamptz '2000-01-01 00:00:00+00') >= seen_since)
    order by r.public_location operator(extensions.<->) c, r.id
    limit max offset skip;
end $$;

-- Coincidencias -----------------------------------------------------------------------------------
-- Umbral provisional y SIN CALIBRAR (docs/plan-app-m2.md): único lugar donde vive.
create function private.similarity(score real) returns text
language sql immutable set search_path = '' as $$
  select case when score >= 0.65::real then 'high' else 'medium' end $$;

-- Redefine la de pipeline_v1. (1) Las dos seen_at van redondeadas a su tanda, en los filtros y en el score:
-- report_matches revela si un par existe y, con la hora exacta, perdidos falsos y búsqueda binaria la
-- deducían. (2) Sin "uno por autor", que delataba qué avisos son de la misma persona: se guardan hasta 50
-- pares y se muestran 10, así tras un "No es" aparece el siguiente.
-- (3) Al procesar un avistamiento, hasta 5 perdidos por autor: sin tope, una cuenta con 50 perdidos falsos
-- dejaba fuera al dueño real. No delata autoría: cada dueño solo ve las coincidencias de sus avisos.
-- date_bin en línea y no private.bin15: no se puede inlinear y por fila costaba más del doble.
create or replace function private.match_reports(rid uuid)
returns table (lost_report_id uuid, other_report_id uuid, score real)
language sql stable security definer set search_path = '' as $$
  select t.lost_id, t.other_id, t.points from (
  select c.*, row_number() over (partition by c.lost_author order by c.points desc, c.lost_id) as nth from (
    select case when me.kind = 'lost' then me.id else r.id end as lost_id,
      case when me.kind <> 'lost' then r.author_id end as lost_author,
      case when me.kind = 'lost' then r.id else me.id end as other_id,
      (0.7 * max(1 - (mp.embedding operator(extensions.<=>) op.embedding))
        + 0.2 * exp(-extensions.st_distance(me.public_location, r.public_location) / 2000)
        + 0.1 * exp(-abs(extract(epoch from date_bin('15 minutes', me.seen_at, timestamptz '2000-01-01Z') - date_bin('15 minutes', r.seen_at, timestamptz '2000-01-01Z')))::float8
          / (14 * 86400)))::real as points
    from public.reports me
    join public.reports r on extensions.st_dwithin(r.public_location, me.public_location, 10000)
    join public.report_photos mp on mp.report_id = me.id and mp.process_status = 'done'
    join public.report_photos op
      on op.report_id = r.id and op.process_status = 'done' and op.model_version = mp.model_version
    where me.id = rid
      and private.is_public(me.status, me.hidden_at, me.public_after)
      -- La misma regla que private.is_public, en línea: la función no se puede inlinear y por fila
      -- costaba más que todo lo demás junto. Si cambia la regla, cambia aquí.
      and r.status = 'active' and r.hidden_at is null and r.public_after < (select private.bin15(now()))
      and r.author_id <> me.author_id
      and (me.kind = 'lost' and r.kind in ('sighted', 'sheltered')
        or r.kind = 'lost' and me.kind in ('sighted', 'sheltered'))
      and abs(extract(epoch from date_bin('15 minutes', me.seen_at, timestamptz '2000-01-01Z') - date_bin('15 minutes', r.seen_at, timestamptz '2000-01-01Z'))) <= 60 * 86400
      -- El avistamiento no es anterior a la pérdida por más de 1 día (la fecha del dueño puede fallar).
      and case when me.kind = 'lost' then date_bin('15 minutes', r.seen_at, timestamptz '2000-01-01Z') - date_bin('15 minutes', me.seen_at, timestamptz '2000-01-01Z')
        else date_bin('15 minutes', me.seen_at, timestamptz '2000-01-01Z') - date_bin('15 minutes', r.seen_at, timestamptz '2000-01-01Z') end >= interval '-1 day'
    group by me.id, r.id) c) t
  where t.lost_author is null or t.nth <= 5
  order by t.points desc, t.lost_id, t.other_id
  limit 50 $$;

-- Redefine la de pipeline_v1: el score sube también en un par ya decidido (solo se escribe el score); si
-- no, deshacer un "No es" dejaba el de la primera foto.
create or replace function private.create_matches(rid uuid) returns void
language sql security definer set search_path = '' as $$
  with found as materialized (select * from private.match_reports(rid)),
  alive as materialized (
    select r.id from public.reports r
    where r.id in (select f.lost_report_id from found f union all select f.other_report_id from found f)
    for key share skip locked)
  insert into public.matches as m (lost_report_id, other_report_id, score)
  select f.lost_report_id, f.other_report_id, f.score from found f
  where f.lost_report_id in (select a.id from alive a) and f.other_report_id in (select a.id from alive a)
  on conflict (lost_report_id, other_report_id) do update set score = greatest(m.score, excluded.score) $$;

-- Lo que se puede mostrar (y confirmar) como candidato: público y con al menos una foto procesada.
create function private.is_candidate(rid uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.reports r where r.id = rid
    and private.is_public(r.status, r.hidden_at, r.public_after)
    and exists (select 1 from public.report_photos p where p.report_id = r.id and p.process_status = 'done')) $$;

-- Solo el autor de un perdido activo. Nunca el score ni las fechas del par. Los confirmados primero.
create function public.report_matches(report_id uuid)
returns table (
  match_id uuid, similarity text, match_status public.match_status,
  id uuid, kind public.report_kind, name text, description text, verification_question text,
  lat double precision, lng double precision, seen_at timestamptz, published_at timestamptz,
  size public.dog_size, sex public.dog_sex, colors public.dog_color[], has_collar boolean, breed_guess text,
  photo_paths text[], distance_m double precision)
language sql stable security definer set search_path = '' as $$
  select m.id, private.similarity(m.score), m.status,
    r.id, r.kind, r.name, r.description, r.verification_question,
    extensions.st_y(r.public_location::extensions.geometry), extensions.st_x(r.public_location::extensions.geometry),
    private.bin15(r.seen_at), private.bin15(r.public_after) + interval '15 minutes',
    a.size, a.sex, a.colors, a.has_collar, a.breed_guess,
    array(select p.public_path from public.report_photos p
      where p.report_id = r.id and p.process_status = 'done' order by p.position),
    extensions.st_distance(me.public_location, r.public_location)
  from public.reports me
  join public.matches m on m.lost_report_id = me.id and m.status <> 'rejected'
  join public.reports r on r.id = m.other_report_id
  left join public.report_attributes a on a.report_id = r.id
  where me.id = report_matches.report_id and me.author_id = (select auth.uid())
    and me.status = 'active' and me.hidden_at is null
    and private.is_candidate(r.id)
  order by (m.status = 'confirmed') desc, m.score desc, m.id
  limit 10 $$;

-- "¿Es él?": solo el autor del perdido. Decide una sola vez, desde `suggested`. Sin `is_same` (null) deshace:
-- un toque por error en "No es" escondería para siempre al perro que se busca. Confirmar exige que el
-- candidato siga visible como en report_matches; rechazar y deshacer, no.
create function public.decide_match(match_id uuid, is_same boolean default null) returns boolean
language sql security definer set search_path = '' as $$
  with u as (
    update public.matches m
    set status = (case when is_same is null then 'suggested' when is_same then 'confirmed' else 'rejected' end)::public.match_status,
      decided_by = case when is_same is not null then (select auth.uid()) end,
      decided_at = case when is_same is not null then now() end
    from public.reports r
    where m.id = decide_match.match_id and r.id = m.lost_report_id and r.author_id = (select auth.uid())
      and private.is_account() and (m.status = 'suggested') = (is_same is not null)
      and (is_same is not true
        or r.status = 'active' and r.hidden_at is null and private.is_candidate(m.other_report_id))
    returning 1)
  select exists (select 1 from u) $$;

revoke all on function private.similarity(real), private.is_candidate(uuid),
  public.publish_report(uuid, public.report_kind, double precision, double precision, timestamptz, text[], text, text,
    text, public.dog_size, public.dog_sex, public.dog_color[], boolean, text),
  public.search_reports(double precision, double precision, integer, public.report_kind[], integer, integer, timestamptz),
  public.report_matches(uuid), public.decide_match(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.search_reports(double precision, double precision, integer, public.report_kind[], integer, integer, timestamptz)
  to anon, authenticated;
grant execute on function
  public.publish_report(uuid, public.report_kind, double precision, double precision, timestamptz, text[], text, text,
    text, public.dog_size, public.dog_sex, public.dog_color[], boolean, text),
  public.report_matches(uuid), public.decide_match(uuid, boolean) to authenticated;
