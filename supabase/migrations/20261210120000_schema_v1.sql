-- Esquema v1 (CLA-21). Decisiones: docs/plan-esquema-v1.md.
-- RLS activada en todo y SIN políticas ni grants: CLA-22 abre lo mínimo.
-- No aplicar a la nube hasta tener CLA-22.

-- Privilegios por defecto cerrados (plan, H): lo que cree postgres en public NO nace accesible
-- para anon/authenticated. La forma "in schema" solo quita los grants de Supabase; el default global
-- de PUBLIC (execute en funciones) se quita con la forma sin schema.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;

create type public.report_kind as enum ('lost', 'sighted', 'sheltered', 'community');
create type public.report_status as enum ('active', 'reunited', 'closed');
create type public.process_status as enum ('pending', 'done', 'failed', 'rejected');
create type public.match_status as enum ('suggested', 'confirmed', 'rejected');
create type public.contact_request_status as enum ('pending', 'accepted', 'declined');
create type public.dog_size as enum ('small', 'medium', 'large');
create type public.dog_sex as enum ('male', 'female', 'unknown');
create type public.dog_color as enum ('black', 'white', 'brown', 'tan', 'gray', 'cream', 'reddish', 'brindle');
create type public.device_platform as enum ('ios', 'android');
create type public.flag_target as enum ('report', 'contact_request');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  display_name text check (char_length(display_name) <= 60),
  whatsapp text check (whatsapp ~ '^\+[1-9][0-9]{6,14}$') -- E.164; nunca público
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  kind public.report_kind not null,
  status public.report_status not null default 'active',
  name text check (char_length(name) <= 60),
  description text check (char_length(description) <= 1000),
  verification_question text check (char_length(verification_question) <= 200),
  location extensions.geography(Point, 4326) not null
    check (not extensions.st_isempty(location::extensions.geometry)),
  -- Centro de la celda fija que contiene `location`: 0,003° (~330 m, error máx. ~235 m) o, para
  -- `community`, 0,009° (~1 km, error máx. ~690 m): un perro de barrio está siempre en el mismo sitio
  -- y 30 min de retraso no lo protegen. Determinista a propósito: un desvío aleatorio se promedia con
  -- varios avisos y revela el punto. La celda gruesa se deriva de la fina, floor(floor(x / 0,003) / 3):
  -- la fina cae entera dentro de la gruesa aun sobre un borde, así que publicar el mismo perro con dos
  -- kinds no permite intersectar celdas. Siempre floor de punto flotante (la división entera trunca
  -- hacia cero y rompe el anidado en coordenadas negativas).
  -- Inline (sin función auxiliar): una columna generada exige EXECUTE al rol que inserta y la
  -- función no puede quedar abierta a anon/authenticated.
  public_location extensions.geography(Point, 4326) generated always as (
    extensions.st_setsrid(
      extensions.st_makepoint(
        case when kind = 'community'
          then (floor(floor(extensions.st_x(location::extensions.geometry) / 0.003) / 3) + 0.5) * 0.009
          else (floor(extensions.st_x(location::extensions.geometry) / 0.003) + 0.5) * 0.003 end,
        case when kind = 'community'
          then (floor(floor(extensions.st_y(location::extensions.geometry) / 0.003) / 3) + 0.5) * 0.009
          else (floor(extensions.st_y(location::extensions.geometry) / 0.003) + 0.5) * 0.003 end
      ), 4326
    )::extensions.geography
  ) stored,
  seen_at timestamptz not null,
  public_after timestamptz not null default now(), -- la fija el trigger, nunca el cliente
  hidden_at timestamptz -- solo moderación; separado de status para que un oculto no se reactive solo
);

comment on column public.reports.location is
  'Exacta: solo el autor. Nunca se busca, ordena ni mide con ella: toda búsqueda, coincidencia, alerta y distancia usa public_location (sin índice a propósito).';

create table public.report_attributes (
  report_id uuid primary key references public.reports (id) on delete cascade,
  size public.dog_size,
  sex public.dog_sex not null default 'unknown',
  colors public.dog_color[] not null default '{}',
  has_collar boolean, -- null = no se sabe
  breed_guess text check (char_length(breed_guess) <= 60)
);

create table public.report_photos (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  report_id uuid not null references public.reports (id) on delete cascade,
  storage_path text not null unique,
  public_path text,
  bbox real[] check (bbox is null or cardinality(bbox) = 4),
  embedding extensions.vector(384),
  model_version text,
  quality real check (quality between 0 and 1),
  process_status public.process_status not null default 'pending',
  attempts smallint not null default 0 check (attempts between 0 and 5),
  next_attempt_at timestamptz not null default now(), -- backoff de reintentos
  check ((embedding is null) = (model_version is null)),
  check (process_status <> 'done' or (embedding is not null and public_path is not null))
);

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  lost_report_id uuid not null references public.reports (id) on delete cascade,
  other_report_id uuid not null references public.reports (id) on delete cascade,
  score real not null,
  status public.match_status not null default 'suggested',
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  unique (lost_report_id, other_report_id),
  check (lost_report_id <> other_report_id)
);

create table public.contact_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  report_id uuid not null references public.reports (id) on delete cascade,
  requester_id uuid not null references public.profiles (id) on delete cascade,
  message text not null check (char_length(message) between 1 and 1000),
  answer text check (char_length(answer) <= 500),
  status public.contact_request_status not null default 'pending',
  decided_at timestamptz,
  unique (report_id, requester_id) -- un rechazo no se puede insistir
);

create table public.zone_subscriptions (
  user_id uuid primary key references public.profiles (id) on delete cascade, -- una zona por persona
  created_at timestamptz not null default now(),
  center extensions.geography(Point, 4326) not null
    check (not extensions.st_isempty(center::extensions.geometry)),
  radius_m integer not null default 3000 check (radius_m between 500 and 10000),
  daily_cap smallint not null default 5 check (daily_cap between 1 and 20)
);

create table public.devices (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  expo_push_token text not null unique,
  platform public.device_platform not null
);

create table public.flags (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  target_type public.flag_target not null,
  target_id uuid not null, -- polimórfico: sin FK
  reporter_id uuid references public.profiles (id) on delete set null, -- la denuncia sobrevive a la cuenta
  reason text not null check (char_length(reason) between 1 and 500),
  target_author_id uuid not null, -- sin FK: queda aunque se borre al autor. Lo pone el trigger
  target_snapshot jsonb not null, -- copia del contenido denunciado. Lo pone el trigger
  unique (reporter_id, target_type, target_id)
);

-- Cola de archivos de Storage por borrar (los consume un job con service_role; CLA-23).
create table public.storage_deletions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  storage_path text,
  public_path text,
  check (storage_path is not null or public_path is not null)
);

-- Índices (las FK ya cubiertas por un unique/PK no se repiten).
create index report_photos_embedding_idx on public.report_photos
  using hnsw (embedding extensions.vector_cosine_ops);
create index reports_public_location_idx on public.reports using gist (public_location);
create index zone_subscriptions_center_idx on public.zone_subscriptions using gist (center);
create index reports_author_id_idx on public.reports (author_id);
create index reports_feed_idx on public.reports (public_after desc) where status = 'active' and hidden_at is null;
create index report_photos_report_id_idx on public.report_photos (report_id);
create index report_photos_retry_idx on public.report_photos (next_attempt_at)
  where process_status in ('pending', 'failed');
create index matches_other_report_id_idx on public.matches (other_report_id);
create index matches_decided_by_idx on public.matches (decided_by);
create index contact_requests_requester_id_idx on public.contact_requests (requester_id);
create index devices_user_id_idx on public.devices (user_id);
create index flags_target_idx on public.flags (target_type, target_id);

-- Trigger: perfil al crear usuario en auth.users.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Trigger: la base manda en created_at y public_after (ADR-0006, plan decisión 4).
-- location y kind no cambian tras crear: mover el pin de a poco delata el borde de la celda.
create function public.reports_before_write() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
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

create trigger reports_before_write before insert or update on public.reports
  for each row execute function public.reports_before_write();

-- Trigger: copia del contenido denunciado, tomada de la fila real (se ignora lo que mande el cliente).
-- Nunca incluye ubicación exacta ni WhatsApp.
create function public.flags_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.target_type = 'report' then
    select r.author_id, jsonb_build_object('name', r.name, 'description', r.description, 'kind', r.kind)
      into new.target_author_id, new.target_snapshot
    from public.reports r where r.id = new.target_id;
  else
    select c.requester_id, jsonb_build_object('message', c.message, 'answer', c.answer, 'report_id', c.report_id)
      into new.target_author_id, new.target_snapshot
    from public.contact_requests c where c.id = new.target_id;
  end if;
  if new.target_author_id is null then
    raise exception 'flag target does not exist';
  end if;
  return new;
end $$;

create trigger flags_before_insert before insert on public.flags
  for each row execute function public.flags_before_insert();

-- Trigger: al borrar una foto (también en cascada) o reemplazar su ruta se anotan los archivos
-- que dejan de usarse, para borrarlos de Storage. Solo el reemplazado, nunca uno aún en uso.
create function public.report_photos_queue_deletions() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    insert into public.storage_deletions (storage_path, public_path) values (old.storage_path, old.public_path);
    return old;
  end if;
  if new.storage_path is distinct from old.storage_path
     or (old.public_path is not null and new.public_path is distinct from old.public_path) then
    insert into public.storage_deletions (storage_path, public_path) values (
      case when new.storage_path is distinct from old.storage_path then old.storage_path end,
      case when old.public_path is not null and new.public_path is distinct from old.public_path then old.public_path end);
  end if;
  return new;
end $$;

create trigger report_photos_queue_deletions after update or delete on public.report_photos
  for each row execute function public.report_photos_queue_deletions();

-- RLS sin políticas + sin grants: CLA-22 concede lo que cada política necesite.
alter table public.profiles enable row level security;
alter table public.reports enable row level security;
alter table public.report_attributes enable row level security;
alter table public.report_photos enable row level security;
alter table public.matches enable row level security;
alter table public.contact_requests enable row level security;
alter table public.zone_subscriptions enable row level security;
alter table public.devices enable row level security;
alter table public.flags enable row level security;
alter table public.storage_deletions enable row level security;

revoke all on public.profiles, public.reports, public.report_attributes, public.report_photos,
  public.matches, public.contact_requests, public.zone_subscriptions, public.devices, public.flags,
  public.storage_deletions from anon, authenticated;

-- service_role (Edge Functions) con permisos explícitos: no depende de los defaults.
grant all on all tables in schema public to service_role;
