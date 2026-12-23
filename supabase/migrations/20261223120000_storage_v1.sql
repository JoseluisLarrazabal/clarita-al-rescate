-- Storage v1 (CLA-23). Decisiones: docs/plan-storage-v1.md.
-- originals: privado; la app sube a su prefijo y process-photo lo borra al terminar.
-- photos: público por URL; solo escribe service_role (derivadas sin EXIF, ruta aleatoria sin uid).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('originals', 'originals', false, 3145728, '{image/jpeg,image/png,image/webp}'),
  ('photos', 'photos', true, 204800, '{image/webp,image/jpeg}');

-- Orden y tope de 5 fotos por aviso; el unique evita la carrera de contar y después insertar.
alter table public.report_photos add column position smallint not null check (position between 0 and 4);
alter table public.report_photos add constraint report_photos_report_id_position_key unique (report_id, position);
drop index public.report_photos_report_id_idx; -- lo cubre el unique anterior
create index storage_deletions_storage_path_idx on public.storage_deletions (storage_path);

-- Ruta <uid>/<uuid>.<ext>.
create function private.is_own_original_path(path text) returns boolean
language sql stable set search_path = '' as $$
  select path ~ ('^' || (select auth.uid())::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp)$') $$;

-- Hasta 50 originales vivos por persona (10 avisos por hora x 5 fotos). En un trigger y no en la política:
-- Storage evalúa la política antes de guardar (o al firmar la URL de subida) e inserta después como
-- superusuario. Prefijo literal, no LIKE: el trigger corre antes que la política y un `_` en la ruta
-- contaría archivos ajenos y permitiría deducir uids. user_metadata lo manda el cliente (hasta 1 MB) y ocuparía la base: no se guarda.
create function private.originals_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare owner_prefix text := split_part(new.name, '/', 1);
begin
  perform pg_advisory_xact_lock(hashtextextended('originals/' || owner_prefix, 0));
  if (select count(*) from storage.objects o
      where o.bucket_id = 'originals' and starts_with(o.name, owner_prefix || '/')) >= 50 then
    raise exception 'too many originals' using errcode = '42501';
  end if;
  new.user_metadata := null;
  return new;
end $$;
create trigger originals_before_insert before insert on storage.objects
  for each row when (new.bucket_id = 'originals') execute function private.originals_before_insert();

-- La fila de la foto solo apunta a un original ya subido por quien la crea y que no espera borrado:
-- si se reusara la ruta de una foto quitada, el job de limpieza borraría una foto en uso.
create function private.owns_original(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from storage.objects o
    where o.bucket_id = 'originals' and o.name = path and o.owner_id = (select auth.uid())::text)
    and not exists (select 1 from public.storage_deletions d where d.storage_path = path) $$;

revoke all on function private.is_own_original_path(text), private.owns_original(text),
  private.originals_before_insert() from public, anon, authenticated;
grant execute on function private.is_own_original_path(text), private.owns_original(text) to authenticated;

-- Solo insert: sin select, update ni delete, nadie lista, reemplaza ni borra objetos desde la app.
create policy originals_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'originals' and private.is_own_original_path(name));

-- report_photos de avisos propios. storage_path, embedding y quality siguen sin lectura.
grant select (id, report_id, position, public_path, process_status, created_at) on public.report_photos to authenticated;
grant insert (report_id, position, storage_path) on public.report_photos to authenticated;
grant delete on public.report_photos to authenticated;
create policy report_photos_select on public.report_photos for select to authenticated
  using (private.owns_report(report_id));
create policy report_photos_insert on public.report_photos for insert to authenticated
  with check (private.owns_report(report_id) and private.owns_original(storage_path));
create policy report_photos_delete on public.report_photos for delete to authenticated
  using (private.owns_report(report_id));

-- La copia de la denuncia suma las fotos públicas. La limpieza (M2-07) no borra archivos citados aquí.
create or replace function public.flags_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.target_type = 'report' then
    select r.author_id, jsonb_build_object('name', r.name, 'description', r.description, 'kind', r.kind,
        'verification_question', r.verification_question,
        'breed_guess', (select a.breed_guess from public.report_attributes a where a.report_id = r.id),
        'photos', array(select p.public_path from public.report_photos p
          where p.report_id = r.id and p.process_status = 'done' order by p.position))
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

-- La salida pública suma las fotos procesadas. Cambia el tipo de retorno: hay que recrear.
drop function public.search_reports(double precision, double precision, integer, public.report_kind[], integer, integer);
drop function public.get_report(uuid);

create function public.search_reports(
  center_lat double precision, center_lng double precision, radius_m integer,
  kinds public.report_kind[] default null, max integer default 50, skip integer default 0)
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
  size public.dog_size, sex public.dog_sex, colors public.dog_color[], has_collar boolean, breed_guess text,
  photo_paths text[])
language sql stable security definer set search_path = '' as $$
  select r.id, r.kind, r.name, r.description, r.verification_question,
    extensions.st_y(r.public_location::extensions.geometry), extensions.st_x(r.public_location::extensions.geometry),
    private.bin15(r.seen_at), private.bin15(r.public_after) + interval '15 minutes',
    a.size, a.sex, a.colors, a.has_collar, a.breed_guess,
    array(select p.public_path from public.report_photos p
      where p.report_id = r.id and p.process_status = 'done' order by p.position)
  from public.reports r left join public.report_attributes a on a.report_id = r.id
  where r.id = get_report.id and private.is_public(r.status, r.hidden_at, r.public_after) $$;

revoke all on function public.search_reports(double precision, double precision, integer, public.report_kind[], integer, integer),
  public.get_report(uuid) from public, anon, authenticated;
grant execute on function public.search_reports(double precision, double precision, integer, public.report_kind[], integer, integer),
  public.get_report(uuid) to anon, authenticated;
