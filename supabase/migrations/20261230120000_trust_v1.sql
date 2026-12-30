-- Confianza y anti-abuso. Decisiones: docs/plan-cierre-mvp.md ("Decisiones de trust_v1").
-- Errores nuevos (SQLSTATE): KR006 tope de solicitudes de contacto, KR007 tope de denuncias,
-- KR008 cuenta suspendida.

-- Topes por cuenta --------------------------------------------------------------------------------
-- El contador de avisos (rls_v1) pasa a ser uno por persona y acción. Aparte de las filas: borrar no
-- devuelve cupo, y el upsert bloquea la fila, así que las peticiones en paralelo se cuentan una por una.
alter table private.report_quota rename to quota;
alter table private.quota add column action text not null default 'reports';
alter table private.quota alter column action drop default;
alter table private.quota drop constraint report_quota_pkey, add primary key (user_id, action);
alter table private.quota rename constraint report_quota_user_id_fkey to quota_user_id_fkey;

-- Suspender (más abajo) usa auth.users.banned_until. Auth ya no renueva la sesión, pero el token que
-- la persona tiene en la mano sigue valiendo hasta 1 h: lo que gasta cupo lo comprueba aquí.
create function private.is_suspended() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users where id = (select auth.uid()) and banned_until > now()) $$;

create function private.take_slot(act text, cap integer, code text) returns void
language plpgsql security definer set search_path = '' as $$
declare used integer;
begin
  if private.is_suspended() then
    raise exception 'account suspended' using errcode = 'KR008';
  end if;
  insert into private.quota as q (user_id, action, recent) values (auth.uid(), act, array[now()])
  on conflict (user_id, action) do update
    set recent = array(select t from unnest(q.recent) t where t > now() - interval '1 hour') || now()
  returning cardinality(q.recent) into used;
  if used > cap then
    raise exception 'too many %', act using errcode = code;
  end if;
end $$;

create or replace function private.take_report_slot() returns void
language sql security definer set search_path = '' as $$
  select private.take_slot('reports', 10, 'KR001') $$;

-- BEFORE: corre antes que la política y que la validación de la denuncia, así que con el cupo agotado
-- la respuesta es la misma exista o no el objetivo. Un intento rechazado se deshace con su cupo.
create function private.quota_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then
    perform private.take_slot(tg_argv[0], tg_argv[1]::integer, tg_argv[2]);
  end if;
  return new;
end $$;
create trigger contact_requests_quota before insert on public.contact_requests
  for each row execute function private.quota_before_insert('contact_requests', '5', 'KR006');
-- Los triggers corren por orden de nombre: este va antes de flags_before_insert.
create trigger flags_a_quota before insert on public.flags
  for each row execute function private.quota_before_insert('flags', '10', 'KR007');

-- Ocultar solo ------------------------------------------------------------------------------------
-- reviewed_at: la pone quien modera. Una denuncia revisada ya no cuenta, así que un aviso restaurado
-- necesita 3 nuevas, sin comparar relojes.
alter table public.flags add column reviewed_at timestamptz;

create function private.flags_after_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Candado y DESPUÉS contar (sentencia aparte, foto nueva): sin él, dos denuncias simultáneas no se
  -- ven y el aviso no se oculta nunca. El mismo candado ordena la denuncia con el borrado del aviso.
  perform 1 from public.reports where id = new.target_id for no key update;
  update public.reports r set hidden_at = now()
  where r.id = new.target_id and r.hidden_at is null
    -- Una por cuenta (unique). Las de cuentas borradas no cuentan: si no, una sola persona denuncia,
    -- borra su cuenta, vuelve a entrar con el mismo correo y repite.
    and (select count(*) from public.flags f where f.target_type = 'report' and f.target_id = r.id
      and f.reporter_id is not null and f.reviewed_at is null) >= 3;
  return null;
end $$;
create trigger flags_after_insert after insert on public.flags
  for each row when (new.target_type = 'report') execute function private.flags_after_insert();

-- Aviso oculto y aviso borrado con pruebas ---------------------------------------------------------
-- deleted_at: el autor lo borró pero hay solicitudes o denuncias. Sale de la vista de todos (también
-- la suya) y la fila queda 90 días. Nunca está activo: búsquedas, coincidencias, contacto y la cola de
-- fotos ya exigen `active`.
alter table public.reports
  add column deleted_at timestamptz,
  add constraint reports_deleted_check check (deleted_at is null or status <> 'active');

-- Borrado de verdad: sin pruebas, por la purga o el dueño de la base, y en la cascada de borrar la
-- cuenta (el perfil ya no está). Devolver null hace que el DELETE del autor responda 0 filas.
create function private.reports_before_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is distinct from old.author_id
    or not exists (select 1 from public.profiles where id = old.author_id)
    or not exists (select 1 from public.contact_requests where report_id = old.id
      union all select 1 from public.flags where target_type = 'report' and target_id = old.id) then
    return old;
  end if;
  -- Sin client_ref: publicar otra vez con el mismo crea un aviso nuevo, como tras un borrado normal.
  update public.reports set deleted_at = now(), client_ref = null,
    status = case when status = 'active' then 'closed'::public.report_status else status end
  where id = old.id;
  return null;
end $$;
create trigger reports_before_delete before delete on public.reports
  for each row execute function private.reports_before_delete();

-- owns_report es para leer (un oculto se lee, uno borrado no); can_edit_report, para escribir.
create or replace function private.owns_report(rid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.reports where id = rid and author_id = (select auth.uid())
    and deleted_at is null) $$;

create function private.can_edit_report(rid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.reports where id = rid and author_id = (select auth.uid())
    and hidden_at is null and deleted_at is null) $$;

alter policy reports_select on public.reports
  using (author_id = (select auth.uid()) and deleted_at is null);
alter policy reports_update on public.reports
  using (author_id = (select auth.uid()) and hidden_at is null and deleted_at is null)
  with check (author_id = (select auth.uid()));
alter policy reports_delete on public.reports
  using (author_id = (select auth.uid()) and hidden_at is null and deleted_at is null);
alter policy report_attributes_insert on public.report_attributes
  with check (private.can_edit_report(report_id));
alter policy report_attributes_update on public.report_attributes
  using (private.can_edit_report(report_id)) with check (private.can_edit_report(report_id));
alter policy report_photos_insert on public.report_photos
  with check (private.can_edit_report(report_id) and private.owns_original(storage_path));
alter policy report_photos_delete on public.report_photos
  using (private.can_edit_report(report_id));

create or replace function public.respond_contact_request(request_id uuid, accept boolean) returns boolean
language sql security definer set search_path = '' as $$
  with u as (
    update public.contact_requests c
    set status = (case when accept then 'accepted' else 'declined' end)::public.contact_request_status,
      decided_at = now()
    from public.reports r
    where c.id = request_id and accept is not null and c.status = 'pending' and r.id = c.report_id
      and r.hidden_at is null and r.deleted_at is null
      and private.is_account() and r.author_id = (select auth.uid())
      and (not accept or exists (select 1 from public.profiles p where p.id = r.author_id and p.whatsapp is not null))
    returning 1)
  select exists (select 1 from u) $$;

-- Borrar la cuenta ---------------------------------------------------------------------------------
-- Todo cae en cascada desde auth.users (los archivos, por la cola storage_deletions); quedan las copias
-- dentro de denuncias. Suspendida no: borrar y volver a entrar con el mismo correo saltaría la suspensión.
create function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.is_suspended() then
    raise exception 'account suspended' using errcode = 'KR008';
  end if;
  delete from auth.users where id = auth.uid();
end $$;

-- Retención ----------------------------------------------------------------------------------------
-- Las derivadas citadas solo por denuncias purgadas quedan huérfanas y las borra storage_cleanup.
create function private.purge_expired() returns void
language sql set search_path = '' as $$
  delete from public.flags where created_at < now() - interval '90 days';
  delete from public.reports where deleted_at < now() - interval '90 days' $$;

select cron.schedule('retention', '41 7 * * *', 'select private.purge_expired()');

-- Moderación: solo el dueño de la base, desde el editor SQL. -----------------------------------------
-- Lo denunciado y sin revisar; primero lo que ya está oculto.
create view private.moderation_queue as
  select f.target_type, f.target_id, f.target_author_id as author_id, r.hidden_at, r.deleted_at,
    count(*)::integer as flags, array_agg(f.reason order by f.created_at) as reasons, max(f.created_at) as last_flag_at
  from public.flags f left join public.reports r on f.target_type = 'report' and r.id = f.target_id
  where f.reviewed_at is null
  group by f.target_type, f.target_id, f.target_author_id, r.hidden_at, r.deleted_at
  order by r.hidden_at is null, count(*) desc, max(f.created_at);

create function private.restore_report(rid uuid) returns void
language sql set search_path = '' as $$
  update public.reports set hidden_at = null where id = rid;
  update public.flags set reviewed_at = now()
  where target_type = 'report' and target_id = rid and reviewed_at is null $$;

-- El aviso queda oculto y sin fotos. storage_cleanup nunca borra una foto citada en una denuncia, así
-- que se quita la cita (el texto denunciado se conserva); borrar las filas encola los archivos.
create function private.confirm_removal(rid uuid) returns void
language sql set search_path = '' as $$
  update public.reports set hidden_at = coalesce(hidden_at, now()) where id = rid;
  update public.flags set reviewed_at = coalesce(reviewed_at, now()), target_snapshot = target_snapshot - 'photos'
  where target_type = 'report' and target_id = rid;
  delete from public.report_photos where report_id = rid $$;

-- Suspende (null levanta la suspensión) y oculta sus avisos: con eso no responde solicitudes ni se
-- entrega su WhatsApp. Al levantarla, los avisos se restauran uno por uno.
create function private.suspend_user(uid uuid, banned_to timestamptz default now() + interval '100 years') returns void
language sql set search_path = '' as $$
  update auth.users set banned_until = banned_to where id = uid;
  update public.reports set hidden_at = now() where author_id = uid and hidden_at is null and banned_to > now() $$;

revoke all on function private.is_suspended(), private.take_slot(text, integer, text), private.quota_before_insert(),
  private.flags_after_insert(), private.reports_before_delete(), private.can_edit_report(uuid), private.purge_expired(),
  private.restore_report(uuid), private.confirm_removal(uuid), private.suspend_user(uuid, timestamptz),
  public.delete_account() from public, anon, authenticated;
revoke all on private.moderation_queue from public, anon, authenticated;
grant execute on function private.can_edit_report(uuid), public.delete_account() to authenticated;
