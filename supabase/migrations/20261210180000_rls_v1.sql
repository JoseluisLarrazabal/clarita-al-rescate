-- RLS v1 (CLA-22). Decisiones: docs/plan-rls-v1.md (sección "Cambios tras la crítica Opus" manda).
-- Lectura pública y datos de otros: solo por funciones security definer. Tablas: solo filas propias.

-- Esquema private: NO está en api.schemas (config.jsonc), así que PostgREST no lo expone.
-- authenticated necesita USAGE y EXECUTE en los ayudantes porque las políticas corren como el invocador.
create schema private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

-- Cuenta = sesión no anónima. Sin claim is_anonymous no hay cuenta.
create function private.is_account() returns boolean
language sql stable set search_path = '' as $$
  select (select (auth.jwt() ->> 'is_anonymous')::boolean) is false $$;

-- Tandas de 15 min: lo que se publica se redondea hacia abajo y aparece al cerrar la tanda.
create function private.bin15(ts timestamptz) returns timestamptz
language sql immutable set search_path = '' as $$
  select date_bin('15 minutes', ts, timestamptz '2000-01-01 00:00:00+00') $$;

-- Visible públicamente: activo, no oculto y con su tanda cerrada.
create function private.is_public(st public.report_status, hidden timestamptz, after timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select st = 'active' and hidden is null and private.bin15(after) + interval '15 minutes' <= now() $$;

create function private.owns_report(rid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.reports where id = rid and author_id = (select auth.uid())) $$;

-- Pedir contacto: aviso lost/sheltered visible, ajeno, y con respuesta si hay pregunta.
create function private.can_request_contact(rid uuid, ans text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.reports r
    where r.id = rid and r.kind in ('lost', 'sheltered')
      and r.author_id <> (select auth.uid())
      and private.is_public(r.status, r.hidden_at, r.public_after)
      and (r.verification_question is null or coalesce(ans ~ '[^[:space:]]', false))) $$;

-- Tope anti-spam: 10 avisos por persona en cualquier ventana de una hora. Contador aparte porque el
-- autor puede borrar sus avisos; el upsert bloquea la fila, así que peticiones en paralelo se cuentan.
create table private.report_quota (
  user_id uuid primary key references auth.users (id) on delete cascade,
  recent timestamptz[] not null
);
alter table private.report_quota enable row level security;

create function private.take_report_slot() returns void
language plpgsql security definer set search_path = '' as $$
declare used integer;
begin
  insert into private.report_quota as q (user_id, recent) values (auth.uid(), array[now()])
  on conflict (user_id) do update
    set recent = array(select t from unnest(q.recent) t where t > now() - interval '1 hour') || now()
  returning cardinality(q.recent) into used;
  if used > 10 then
    raise exception 'too many reports';
  end if;
end $$;

revoke all on function private.is_account(), private.bin15(timestamptz),
  private.is_public(public.report_status, timestamptz, timestamptz), private.owns_report(uuid),
  private.can_request_contact(uuid, text), private.take_report_slot() from public, anon, authenticated;
grant execute on function private.is_account(), private.owns_report(uuid),
  private.can_request_contact(uuid, text), private.take_report_slot() to authenticated;

-- Pregunta de verificación solo en avisos de lost/sheltered; en blanco no vale (sin pregunta = null).
alter table public.reports add constraint reports_question_kind_check
  check (verification_question is null or (kind in ('lost', 'sheltered') and verification_question ~ '[^[:space:]]'));

-- Desde aquí escriben clientes y otros leen: sin fechas ni puntos absurdos, ni listas sin límite.
alter table public.reports
  add constraint reports_seen_at_check check (seen_at >= timestamptz '2020-01-01 00:00:00+00'),
  add constraint reports_location_nan_check check (
    extensions.st_x(location::extensions.geometry) <> 'NaN' and extensions.st_y(location::extensions.geometry) <> 'NaN');
alter table public.report_attributes add constraint report_attributes_colors_check
  check (cardinality(colors) <= 8 and array_position(colors, null) is null);

-- Autoría por defecto desde el token: nadie elige author_id, requester_id ni reporter_id.
alter table public.reports alter column author_id set default auth.uid();
alter table public.contact_requests alter column requester_id set default auth.uid();
alter table public.flags alter column reporter_id set default auth.uid();

-- El tope anti-spam corre solo con sesión (auth.uid()): seed, tests y service_role no pasan por él.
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
  end if;
  new.seen_at := least(new.seen_at, now()); -- un reloj adelantado no debe impedir el aviso
  return new;
end $$;

-- Denuncias sin oráculo de existencia: un único mensaje si el objetivo no existe, no es visible,
-- es propio o el denunciante no participa. Quien pidió contacto puede denunciar aunque el aviso ya
-- esté cerrado u oculto: si no, el estafador cierra el aviso y evita la denuncia. Copia solo de la fila real; nunca ubicación ni WhatsApp.
create or replace function public.flags_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.target_type = 'report' then
    select r.author_id, jsonb_build_object('name', r.name, 'description', r.description, 'kind', r.kind,
        'verification_question', r.verification_question,
        'breed_guess', (select a.breed_guess from public.report_attributes a where a.report_id = r.id))
      into new.target_author_id, new.target_snapshot
    from public.reports r
    where r.id = new.target_id
      and r.author_id is distinct from new.reporter_id
      and (private.is_public(r.status, r.hidden_at, r.public_after) or exists (
        select 1 from public.contact_requests c where c.report_id = r.id and c.requester_id = new.reporter_id));
  else
    -- Solo participa quien es autor del aviso al que se pidió contacto.
    select c.requester_id, jsonb_build_object('message', c.message, 'answer', c.answer, 'report_id', c.report_id)
      into new.target_author_id, new.target_snapshot
    from public.contact_requests c join public.reports r on r.id = c.report_id
    where c.id = new.target_id and r.author_id is not distinct from new.reporter_id;
  end if;
  if new.target_author_id is null then
    raise exception 'flag not allowed';
  end if;
  return new;
end $$;

-- Funciones públicas ---------------------------------------------------------------------------
-- Salida: nunca location, author_id, created_at, public_after ni hidden_at. Fechas en tandas de 15 min.
-- Entradas de centro: center_lat/center_lng (lat/lng son las columnas de salida).
create function public.search_reports(
  center_lat double precision, center_lng double precision, radius_m integer,
  kinds public.report_kind[] default null, max integer default 50, skip integer default 0)
returns table (
  id uuid, kind public.report_kind, name text, description text, verification_question text,
  lat double precision, lng double precision, seen_at timestamptz, published_at timestamptz,
  size public.dog_size, sex public.dog_sex, colors public.dog_color[], has_collar boolean,
  breed_guess text, distance_m double precision)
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
  c := extensions.st_setsrid(extensions.st_makepoint(center_lng, center_lat), 4326)::extensions.geography;
  return query
    select r.id, r.kind, r.name, r.description, r.verification_question,
      extensions.st_y(r.public_location::extensions.geometry), extensions.st_x(r.public_location::extensions.geometry),
      private.bin15(r.seen_at), private.bin15(r.public_after) + interval '15 minutes',
      a.size, a.sex, a.colors, a.has_collar, a.breed_guess,
      r.public_location operator(extensions.<->) c
    from public.reports r left join public.report_attributes a on a.report_id = r.id
    where private.is_public(r.status, r.hidden_at, r.public_after)
      and extensions.st_dwithin(r.public_location, c, radius_m)
      and (kinds is null or r.kind = any (kinds))
    order by r.public_location operator(extensions.<->) c, r.id
    limit max offset skip;
end $$;

create function public.get_report(id uuid)
returns table (
  id uuid, kind public.report_kind, name text, description text, verification_question text,
  lat double precision, lng double precision, seen_at timestamptz, published_at timestamptz,
  size public.dog_size, sex public.dog_sex, colors public.dog_color[], has_collar boolean, breed_guess text)
language sql stable security definer set search_path = '' as $$
  select r.id, r.kind, r.name, r.description, r.verification_question,
    extensions.st_y(r.public_location::extensions.geometry), extensions.st_x(r.public_location::extensions.geometry),
    private.bin15(r.seen_at), private.bin15(r.public_after) + interval '15 minutes',
    a.size, a.sex, a.colors, a.has_collar, a.breed_guess
  from public.reports r left join public.report_attributes a on a.report_id = r.id
  where r.id = get_report.id and private.is_public(r.status, r.hidden_at, r.public_after) $$;

-- Un solo UPDATE: solo el autor, solo desde pending, y no se acepta sin WhatsApp propio.
-- Devuelve false si no hizo nada (sin distinguir el motivo).
create function public.respond_contact_request(request_id uuid, accept boolean) returns boolean
language sql security definer set search_path = '' as $$
  with u as (
    update public.contact_requests c
    set status = (case when accept then 'accepted' else 'declined' end)::public.contact_request_status,
      decided_at = now()
    from public.reports r
    where c.id = request_id and accept is not null and c.status = 'pending' and r.id = c.report_id
      and private.is_account() and r.author_id = (select auth.uid())
      and (not accept or exists (select 1 from public.profiles p where p.id = r.author_id and p.whatsapp is not null))
    returning 1)
  select exists (select 1 from u) $$;

-- WhatsApp del autor: solo quien pidió, con la solicitud aceptada y el aviso activo y no oculto. Si no,
-- null. Cerrar el aviso corta el acceso: quien ya no participa no debe recibir un número nuevo.
create function public.contact_whatsapp(request_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select p.whatsapp
  from public.contact_requests c
  join public.reports r on r.id = c.report_id
  join public.profiles p on p.id = r.author_id
  where c.id = request_id and c.requester_id = (select auth.uid()) and c.status = 'accepted'
    and r.status = 'active' and r.hidden_at is null and private.is_account() $$;

revoke all on function public.search_reports(double precision, double precision, integer, public.report_kind[], integer, integer),
  public.get_report(uuid), public.respond_contact_request(uuid, boolean), public.contact_whatsapp(uuid)
  from public, anon, authenticated;
grant execute on function public.search_reports(double precision, double precision, integer, public.report_kind[], integer, integer),
  public.get_report(uuid) to anon, authenticated;
grant execute on function public.respond_contact_request(uuid, boolean), public.contact_whatsapp(uuid) to authenticated;

-- Tablas: grants por columna (insert sin id, status, decided_at, hidden_at, created_at, public_after:
-- si id fuera enviable, la clave duplicada revelaría avisos ocultos) y políticas por fila propia.
-- La sesión anónima también es authenticated: lo que la distingue de una cuenta va en with check.

-- profiles
grant select on public.profiles to authenticated;
grant update (display_name, whatsapp) on public.profiles to authenticated;
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()) and (whatsapp is null or private.is_account()));

-- reports
grant select, delete on public.reports to authenticated;
grant insert (kind, name, description, verification_question, location, seen_at) on public.reports to authenticated;
grant update (status, name, description, verification_question) on public.reports to authenticated;
create policy reports_select on public.reports for select to authenticated
  using (author_id = (select auth.uid()));
create policy reports_insert on public.reports for insert to authenticated
  with check (author_id = (select auth.uid()) and (kind = 'sighted' or private.is_account()));
create policy reports_update on public.reports for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy reports_delete on public.reports for delete to authenticated
  using (author_id = (select auth.uid()));

-- report_attributes (de avisos propios)
grant select on public.report_attributes to authenticated;
grant insert (report_id, size, sex, colors, has_collar, breed_guess) on public.report_attributes to authenticated;
grant update (size, sex, colors, has_collar, breed_guess) on public.report_attributes to authenticated;
create policy report_attributes_select on public.report_attributes for select to authenticated
  using (private.owns_report(report_id));
create policy report_attributes_insert on public.report_attributes for insert to authenticated
  with check (private.owns_report(report_id));
create policy report_attributes_update on public.report_attributes for update to authenticated
  using (private.owns_report(report_id)) with check (private.owns_report(report_id));

-- contact_requests: solo cuentas. Sin update: se responde con respond_contact_request.
grant select on public.contact_requests to authenticated;
grant insert (report_id, message, answer) on public.contact_requests to authenticated;
create policy contact_requests_select on public.contact_requests for select to authenticated
  using (private.is_account() and (requester_id = (select auth.uid()) or private.owns_report(report_id)));
create policy contact_requests_insert on public.contact_requests for insert to authenticated
  with check (private.is_account() and requester_id = (select auth.uid())
    and private.can_request_contact(report_id, answer));

-- flags: sin select. Visibilidad, participación y autodenuncia las valida el trigger.
grant insert (target_type, target_id, reason) on public.flags to authenticated;
create policy flags_insert on public.flags for insert to authenticated
  with check (private.is_account() and reporter_id = (select auth.uid()));
