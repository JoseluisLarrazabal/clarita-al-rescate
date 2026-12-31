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
create function private.is_suspended(uid uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users where id = uid and banned_until > now()) $$;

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

-- Por qué está oculto, y si moderación ya lo restauró ---------------------------------------------
-- hidden_reason: `flags` (3 denuncias), `moderation`, `suspension` (se deshace al levantarla) o
-- `removed` (retiro confirmado). restored_at va en el aviso y no en las denuncias: se purgan a los 90 días.
alter table public.reports
  add column hidden_reason text,
  add column restored_at timestamptz;

-- Ocultar a mano en el editor SQL queda como `moderation`, también sobre algo ya oculto por otra razón
-- (si no, levantar una suspensión lo mostraría); un retirado sigue retirado. Y la marca de restaurado
-- cubre solo lo que se revisó: cambiar el texto la borra, lo haga quien lo haga.
create function private.reports_review_state() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.hidden_at is distinct from old.hidden_at and new.hidden_reason = old.hidden_reason
      and old.hidden_reason <> 'removed' then
      new.hidden_reason := 'moderation';
    end if;
    if (new.name, new.description, new.verification_question)
      is distinct from (old.name, old.description, old.verification_question) then
      new.restored_at := null;
    end if;
  end if;
  new.hidden_reason := case when new.hidden_at is not null then coalesce(new.hidden_reason, 'moderation') end;
  return new;
end $$;
create trigger reports_review_state before insert or update on public.reports
  for each row execute function private.reports_review_state();

-- Lo mismo con la raza y las fotos nuevas, que viven en otras tablas.
create function private.clear_restored() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.reports set restored_at = null where id = new.report_id and restored_at is not null;
  return null;
end $$;
create trigger report_photos_clear_restored after insert on public.report_photos
  for each row execute function private.clear_restored();
create trigger report_attributes_clear_restored_insert after insert on public.report_attributes
  for each row when (new.breed_guess is not null) execute function private.clear_restored();
create trigger report_attributes_clear_restored_update after update on public.report_attributes
  for each row when (new.breed_guess is distinct from old.breed_guess) execute function private.clear_restored();

update public.reports set hidden_reason = 'moderation' where hidden_at is not null;
alter table public.reports add constraint reports_hidden_reason_check check (
  (hidden_at is null) = (hidden_reason is null) and hidden_reason in ('flags', 'moderation', 'suspension', 'removed'));

-- Ocultar solo ------------------------------------------------------------------------------------
-- reviewed_at: la pone quien modera. Una denuncia revisada ya no cuenta.
alter table public.flags add column reviewed_at timestamptz;

create function private.flags_after_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Candado y DESPUÉS contar (sentencia aparte, foto nueva): sin él, dos denuncias simultáneas no se
  -- ven y el aviso no se oculta nunca. El mismo candado ordena la denuncia con el borrado del aviso.
  perform 1 from public.reports where id = new.target_id for no key update;
  -- Restaurado por moderación: no se vuelve a ocultar solo. Oculto por suspensión: pasa a `flags`,
  -- para que levantarla no lo muestre.
  update public.reports r set hidden_at = coalesce(r.hidden_at, now()), hidden_reason = 'flags'
  where r.id = new.target_id and r.restored_at is null
    and (r.hidden_at is null or r.hidden_reason = 'suspension')
    -- Una por cuenta (unique). Las de cuentas borradas no cuentan (si no, una sola persona denuncia,
    -- borra su cuenta, vuelve a entrar con el mismo correo y repite), ni las de cuentas suspendidas.
    and (select count(*) from public.flags f where f.target_type = 'report' and f.target_id = r.id
      and f.reporter_id is not null and f.reviewed_at is null
      and not private.is_suspended(f.reporter_id)) >= 3;
  return null;
end $$;
create trigger flags_after_insert after insert on public.flags
  for each row when (new.target_type = 'report') execute function private.flags_after_insert();

-- Copia del texto al pedir contacto -----------------------------------------------------------------
-- El autor puede editar el aviso antes de borrarlo. Solo texto (≤ 1,3 KB): nunca ubicación, WhatsApp
-- ni fotos. La escribe la base y nadie la lee desde la app: solo pasa a la copia de una denuncia.
alter table public.contact_requests add column report_snapshot jsonb;

create function private.contact_requests_snapshot() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.report_snapshot := (select jsonb_build_object('name', r.name, 'description', r.description,
      'verification_question', r.verification_question, 'kind', r.kind)
    from public.reports r where r.id = new.report_id);
  return new;
end $$;
create trigger contact_requests_snapshot before insert on public.contact_requests
  for each row execute function private.contact_requests_snapshot();

-- El grant de rls_v1 era de toda la tabla: ahora por columna, sin report_snapshot.
revoke select on public.contact_requests from authenticated;
grant select (id, created_at, report_id, requester_id, message, answer, status, decided_at)
  on public.contact_requests to authenticated;

-- La de storage_v1, más `original`: el texto que vio quien denuncia cuando pidió contacto.
create or replace function public.flags_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.target_type = 'report' then
    select r.author_id, jsonb_build_object('name', r.name, 'description', r.description, 'kind', r.kind,
        'verification_question', r.verification_question,
        'breed_guess', (select a.breed_guess from public.report_attributes a where a.report_id = r.id),
        'photos', array(select p.public_path from public.report_photos p
          where p.report_id = r.id and p.process_status = 'done' order by p.position))
        || coalesce((select jsonb_build_object('original', c.report_snapshot) from public.contact_requests c
          where c.report_id = r.id and c.requester_id = new.reporter_id), '{}')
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
  -- Las fotos se van ya (a la cola de Storage): no quedan 90 días en una URL pública. Las citadas en una
  -- denuncia las conserva storage_cleanup.
  delete from public.report_photos where report_id = old.id;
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
      and r.hidden_at is null and r.deleted_at is null and not private.is_suspended(r.author_id)
      and private.is_account() and r.author_id = (select auth.uid())
      and (not accept or exists (select 1 from public.profiles p where p.id = r.author_id and p.whatsapp is not null))
    returning 1)
  select exists (select 1 from u) $$;

-- La de rls_v1, más la suspensión de cualquiera de las dos partes, se haya pasado o no por
-- suspend_user (también vale un banned_until puesto en el panel). El token vigente dura hasta 1 h.
create or replace function public.contact_whatsapp(request_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select p.whatsapp
  from public.contact_requests c
  join public.reports r on r.id = c.report_id
  join public.profiles p on p.id = r.author_id
  where c.id = request_id and c.requester_id = (select auth.uid()) and c.status = 'accepted'
    and r.status = 'active' and r.hidden_at is null and private.is_account()
    and not private.is_suspended() and not private.is_suspended(r.author_id) $$;

-- La de app_v1, más: ni sobre un perdido oculto o borrado, ni con la cuenta suspendida.
create or replace function public.decide_match(match_id uuid, is_same boolean default null) returns boolean
language sql security definer set search_path = '' as $$
  with u as (
    update public.matches m
    set status = (case when is_same is null then 'suggested' when is_same then 'confirmed' else 'rejected' end)::public.match_status,
      decided_by = case when is_same is not null then (select auth.uid()) end,
      decided_at = case when is_same is not null then now() end
    from public.reports r
    where m.id = decide_match.match_id and r.id = m.lost_report_id and r.author_id = (select auth.uid())
      and r.hidden_at is null and r.deleted_at is null and not private.is_suspended()
      and private.is_account() and (m.status = 'suggested') = (is_same is not null)
      and (is_same is not true
        or r.status = 'active' and private.is_candidate(m.other_report_id))
    returning 1)
  select exists (select 1 from u) $$;

-- Borrar la cuenta ---------------------------------------------------------------------------------
-- Todo cae en cascada desde auth.users (los archivos, por la cola storage_deletions); quedan las copias
-- dentro de denuncias. Con solicitudes o denuncias también (derecho de borrado). Suspendida no: borrar y volver a entrar con el mismo correo saltaría la suspensión.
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
  -- Lo retirado se va a los 90 días del retiro (hidden_at), con sus denuncias.
  delete from public.flags where target_type = 'report' and target_id in (
    select id from public.reports where hidden_reason = 'removed' and hidden_at < now() - interval '90 days');
  -- Sin revisar y sobre un aviso que sigue oculto: se quedan hasta que alguien modere.
  delete from public.flags f where f.created_at < now() - interval '90 days'
    and not (f.reviewed_at is null and f.target_type = 'report'
      and exists (select 1 from public.reports r where r.id = f.target_id and r.hidden_at is not null));
  delete from public.reports where deleted_at < now() - interval '90 days'
    or hidden_reason = 'removed' and hidden_at < now() - interval '90 days' $$;

select cron.schedule('retention', '41 7 * * *', 'select private.purge_expired()');

-- Moderación: solo el dueño de la base, desde el editor SQL. -----------------------------------------
-- Lo denunciado sin revisar y lo oculto (menos lo retirado y lo de una suspensión); primero lo oculto.
create view private.moderation_queue as
  with open as (
    select target_type, target_id, target_author_id, count(*)::integer as flags,
      array_agg(reason order by created_at, id) as reasons,
      array_agg(reporter_id order by created_at, id) as reporters, max(created_at) as last_flag_at
    from public.flags where reviewed_at is null
    group by target_type, target_id, target_author_id),
  targets as (
    select target_type, target_id, target_author_id as author_id from open
    union
    select 'report'::public.flag_target, id, author_id from public.reports
    where hidden_at is not null and hidden_reason not in ('removed', 'suspension'))
  select t.target_type, t.target_id, t.author_id, r.hidden_at, r.hidden_reason, r.restored_at, r.deleted_at,
    coalesce(o.flags, 0) as flags, o.reasons, o.reporters, o.last_flag_at
  from targets t
  left join open o on o.target_type = t.target_type and o.target_id = t.target_id
  left join public.reports r on t.target_type = 'report' and r.id = t.target_id
  order by r.hidden_at is null, o.flags desc nulls last, o.last_flag_at;

-- Vuelve a mostrar el aviso y ya no se oculta solo. Sobre uno visible solo descarta sus denuncias. Con
-- el autor suspendido las descarta igual, pero sigue oculto hasta levantar la suspensión.
create function private.restore_report(rid uuid) returns void
language plpgsql set search_path = '' as $$
begin
  update public.reports
  set restored_at = case when hidden_at is not null then now() else restored_at end,
    hidden_at = case when private.is_suspended(author_id) then coalesce(hidden_at, now()) end,
    hidden_reason = case when private.is_suspended(author_id) then 'suspension' end
  where id = rid;
  if not found then
    raise exception 'report not found' using errcode = 'P0002';
  end if;
  update public.flags set reviewed_at = now()
  where target_type = 'report' and target_id = rid and reviewed_at is null;
end $$;

-- El aviso queda oculto y sin fotos. storage_cleanup nunca borra una foto citada en una denuncia, así
-- que se quita la cita (el texto denunciado se conserva); borrar las filas encola los archivos.
create function private.confirm_removal(rid uuid) returns void
language plpgsql set search_path = '' as $$
begin
  -- hidden_at pasa a ser la fecha del retiro: desde ahí corren los 90 días.
  update public.reports set hidden_at = case when hidden_reason = 'removed' then hidden_at else now() end,
    hidden_reason = 'removed'
  where id = rid;
  if not found then
    raise exception 'report not found' using errcode = 'P0002';
  end if;
  update public.flags set reviewed_at = coalesce(reviewed_at, now()), target_snapshot = target_snapshot - 'photos'
  where target_type = 'report' and target_id = rid;
  delete from public.report_photos where report_id = rid;
end $$;

-- Suspensión sin fecha (100 años: GoTrue no lee `infinity`). Rechaza lo que la persona pidió y sigue
-- pendiente, y oculta sus avisos: con eso no responde solicitudes ni se entrega su WhatsApp.
create function private.suspend_user(uid uuid) returns void
language plpgsql set search_path = '' as $$
begin
  update auth.users set banned_until = now() + interval '100 years' where id = uid;
  if not found then
    raise exception 'user not found' using errcode = 'P0002';
  end if;
  update public.contact_requests set status = 'declined', decided_at = now()
  where requester_id = uid and status = 'pending';
  update public.reports set hidden_at = now(), hidden_reason = 'suspension'
  where author_id = uid and hidden_at is null;
end $$;

-- Solo vuelve lo que ocultó la suspensión: ni lo retirado, ni lo oculto por denuncias o moderación.
create function private.unsuspend_user(uid uuid) returns void
language plpgsql set search_path = '' as $$
begin
  update auth.users set banned_until = null where id = uid;
  if not found then
    raise exception 'user not found' using errcode = 'P0002';
  end if;
  update public.reports set hidden_at = null where author_id = uid and hidden_reason = 'suspension';
end $$;

revoke all on function private.is_suspended(uuid), private.take_slot(text, integer, text), private.quota_before_insert(),
  private.flags_after_insert(), private.reports_before_delete(), private.can_edit_report(uuid), private.purge_expired(),
  private.restore_report(uuid), private.confirm_removal(uuid), private.suspend_user(uuid),
  private.unsuspend_user(uuid), private.reports_review_state(), private.clear_restored(), private.contact_requests_snapshot(),
  public.delete_account() from public, anon, authenticated;
revoke all on private.moderation_queue from public, anon, authenticated;
grant execute on function private.can_edit_report(uuid), public.delete_account() to authenticated;
