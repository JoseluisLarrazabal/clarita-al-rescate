-- trust_v1: topes, ocultar solo, aviso oculto y borrado, borrar la cuenta, retención y moderación.
-- Las carreras (dos conexiones) están en supabase/scripts/concurrency.sh. Plan: docs/plan-cierre-mvp.md.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(164);
-- Los ayudantes pg_temp corren también como anon y authenticated (se deshace con el rollback).
alter default privileges grant execute on functions to public;
set constraints all immediate; -- el trigger diferido de reapertura no deja ALTER TABLE después

create function pg_temp.u(n int) returns uuid language sql immutable as $$
  select ('b6000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.r(n int) returns uuid language sql immutable as $$
  select ('c6000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.path(n int, k int) returns text language sql immutable as $$
  select pg_temp.u(n) || '/' || ('e6000000-0000-4000-8000-' || lpad(k::text, 12, '0')) || '.jpg' $$;
create function pg_temp.as(n int, anon_session boolean default false) returns void language plpgsql as $$
begin
  if n = 0 then
    perform set_config('request.jwt.claims', '{"role": "anon"}', true), set_config('role', 'anon', true);
  else
    perform set_config('request.jwt.claims',
      json_build_object('sub', pg_temp.u(n), 'role', 'authenticated', 'is_anonymous', anon_session)::text, true),
      set_config('role', 'authenticated', true);
  end if;
end $$;
create function pg_temp.admin() returns void language sql as $$
  select set_config('role', 'none', true), set_config('request.jwt.claims', '', true) $$;
-- Aviso público, creado como dueño de la base (no gasta cupo).
create function pg_temp.report(n int, author int, k report_kind default 'lost') returns void language sql as $$
  insert into reports (id, author_id, kind, name, location, seen_at)
  values (pg_temp.r(n), pg_temp.u(author), k, 'Aviso ' || n, st_setsrid(st_makepoint(-66.1575, -17.3955), 4326)::geography,
    now() - interval '2 days');
  alter table reports disable trigger reports_before_write;
  update reports set public_after = now() - interval '1 hour' where id = pg_temp.r(n);
  alter table reports enable trigger reports_before_write $$;
create function pg_temp.flag(n int) returns void language sql as $$
  insert into flags (target_type, target_id, reason) values ('report', pg_temp.r(n), 'motivo ' || n) $$;
-- Denuncia de la persona u sobre el aviso n; vuelve a ser dueño de la base.
create function pg_temp.flag_by(u int, n int) returns void language sql as $$
  select pg_temp.as(u);
  select pg_temp.flag(n);
  select pg_temp.admin() $$;
create function pg_temp.ask(n int) returns void language sql as $$
  insert into contact_requests (report_id, message) values (pg_temp.r(n), 'Hola') $$;
create function pg_temp.hidden(n int) returns boolean language sql as $$
  select hidden_at is not null from reports where id = pg_temp.r(n) $$;
create function pg_temp.used(u int, a text) returns int language sql as $$
  select coalesce((select cardinality(recent) from private.quota where user_id = pg_temp.u(u) and action = a), 0) $$;
create function pg_temp.age_quota(minutes int) returns void language sql as $$
  update private.quota set recent = array(select t - minutes * interval '1 minute' from unnest(recent) t) $$;
create function pg_temp.req(u int, n int) returns uuid language sql security definer as $$
  select id from public.contact_requests where requester_id = pg_temp.u(u) and report_id = pg_temp.r(n) $$;
create function pg_temp.original(u int, k int, age interval default '0') returns void language sql as $$
  insert into storage.objects (bucket_id, name, owner_id, created_at)
  values ('originals', pg_temp.path(u, k), pg_temp.u(u)::text, now() - age) $$;
create function pg_temp.done_photo(n int, pub text, pos int default 0) returns void language sql as $$
  insert into report_photos (report_id, position, storage_path, public_path, embedding, model_version, process_status)
  values (pg_temp.r(n), pos, 'tr-' || pub, pub, array_fill(1, array[384])::vector, 'm1', 'done');
  insert into storage.objects (bucket_id, name, created_at) values ('photos', pub, now() - interval '2 days') $$;

insert into auth.users (id, instance_id, aud, role, email, is_anonymous)
select pg_temp.u(n), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  'trust' || n || '@example.com', n = 7
from generate_series(1, 30) n;
delete from reports; -- fuera el seed
delete from flags;
delete from storage_deletions;
update profiles set whatsapp = '+59100000061' where id = pg_temp.u(1);

-- Permisos ----------------------------------------------------------------------------------------
select is((select count(*)::int
  from unnest(array['private.take_slot(text,integer,text)', 'private.is_suspended(uuid)', 'private.restore_report(uuid)',
      'private.confirm_removal(uuid)', 'private.suspend_user(uuid)', 'private.unsuspend_user(uuid)', 'private.purge_expired()',
      'private.contact_requests_snapshot()', 'private.reports_review_state()', 'private.clear_restored()',
      'private.flags_after_insert()', 'private.reports_before_delete()', 'private.quota_before_insert()']) f,
    unnest(array['anon', 'authenticated']) role
  where has_function_privilege(role, f, 'execute')), 0, 'anon y authenticated no ejecutan moderación, purga ni topes');
select ok(not has_function_privilege('anon', 'public.delete_account()', 'execute'), 'anon no ejecuta delete_account');
select is((select count(*)::int from unnest(array['anon', 'authenticated']) r
  where has_table_privilege(r, 'private.moderation_queue', 'select') or has_table_privilege(r, 'private.quota', 'select')), 0,
  'la cola de moderación y los topes no se leen desde la app');
select is((select count(*)::int from (values ('reports', 'deleted_at'), ('reports', 'hidden_reason'), ('reports', 'restored_at'),
    ('flags', 'reviewed_at'), ('contact_requests', 'report_snapshot')) v (t, c)
  where has_column_privilege('authenticated', 'public.' || t, c, 'insert')
    or has_column_privilege('authenticated', 'public.' || t, c, 'update')), 0,
  'nadie escribe deleted_at, hidden_reason, restored_at, reviewed_at ni report_snapshot');
select results_eq($$select has_column_privilege('authenticated', 'public.contact_requests', 'report_snapshot', 'select'),
  has_column_privilege('authenticated', 'public.contact_requests', 'status', 'select')$$,
  $$values (false, true)$$, 'la copia del texto no se lee desde la app; el resto de la solicitud sí');
select pg_temp.as(2);
select throws_ok($$select private.restore_report(gen_random_uuid())$$, '42501', null, 'cuenta: no restaura');
select throws_ok($$select * from private.moderation_queue$$, '42501', null, 'cuenta: no ve la cola');
select pg_temp.admin();
select results_eq($$select schedule::text, command::text from cron.job where jobname = 'retention'$$,
  $$values ('41 7 * * *', 'select private.purge_expired()')$$, 'retención: trabajo diario de pg_cron');

-- Tope de solicitudes: 5 por hora -------------------------------------------------------------------
select pg_temp.report(n, 1) from generate_series(1, 8) n;
select pg_temp.as(2);
select throws_ok($$insert into contact_requests (report_id, message) values (gen_random_uuid(), 'Hola')$$, '42501', null,
  'contacto: bajo el tope, el aviso inexistente sigue dando el error de siempre');
select pg_temp.admin();
select is(pg_temp.used(2, 'contact_requests'), 0, 'un intento rechazado no gasta cupo');
select pg_temp.as(2);
select throws_ok($$insert into contact_requests (report_id, message) select pg_temp.r(n), 'Hola' from generate_series(1, 6) n$$,
  'KR006', 'too many contact_requests', 'contacto: 6 en una sola sentencia no pasan');
select lives_ok($$insert into contact_requests (report_id, message) select pg_temp.r(n), 'Hola' from generate_series(1, 5) n$$,
  'contacto: 5 en una hora');
select throws_ok($$select pg_temp.ask(6)$$, 'KR006', 'too many contact_requests', 'contacto: la 6.ª falla');
select throws_ok($$insert into contact_requests (report_id, message) values (gen_random_uuid(), 'Hola')$$, 'KR006', null,
  'contacto: con el cupo agotado, un aviso inexistente responde igual');
select throws_ok($$select pg_temp.ask(1)$$, 'KR006', null, 'contacto: con el cupo agotado, un repetido responde igual');
select pg_temp.admin();
delete from contact_requests where requester_id = pg_temp.u(2);
select pg_temp.as(2);
select throws_ok($$select pg_temp.ask(6)$$, 'KR006', null, 'contacto: borrar las filas no devuelve cupo');
select pg_temp.as(8);
select lives_ok($$select pg_temp.ask(6)$$, 'contacto: el tope es por cuenta');
select pg_temp.admin();
select pg_temp.age_quota(59);
select pg_temp.as(2);
select throws_ok($$select pg_temp.ask(6)$$, 'KR006', null, 'contacto: a los 59 min sigue contando');
select pg_temp.admin();
select pg_temp.age_quota(2);
select pg_temp.as(2);
select lives_ok($$select pg_temp.ask(6)$$, 'contacto: a los 61 min se libera');
select pg_temp.admin();

-- Tope de denuncias: 10 por hora ---------------------------------------------------------------------
select pg_temp.report(n, 1) from generate_series(101, 112) n;
select pg_temp.as(2);
select lives_ok($$select pg_temp.flag(n) from generate_series(101, 110) n$$, 'denuncias: 10 en una hora');
select throws_ok($$select pg_temp.flag(111)$$, 'KR007', 'too many flags', 'denuncias: la 11.ª falla');
select throws_ok($$insert into flags (target_type, target_id, reason) values ('report', gen_random_uuid(), 'x')$$,
  'KR007', null, 'denuncias: con el cupo agotado, un objetivo inexistente responde igual');
select pg_temp.as(8);
select throws_ok($$insert into flags (target_type, target_id, reason) values ('report', gen_random_uuid(), 'x')$$,
  'P0001', 'flag not allowed', 'denuncias: bajo el tope, el error único de siempre');
select pg_temp.admin();
select is(pg_temp.used(8, 'flags'), 0, 'denuncias: el intento rechazado no gasta cupo');
select pg_temp.age_quota(59);
select pg_temp.as(2);
select throws_ok($$select pg_temp.flag(111)$$, 'KR007', null, 'denuncias: a los 59 min sigue contando');
select pg_temp.admin();
select pg_temp.age_quota(2);
select pg_temp.as(2);
select lives_ok($$select pg_temp.flag(111)$$, 'denuncias: a los 61 min se libera');
select pg_temp.admin();

-- Ocultar solo -----------------------------------------------------------------------------------
select pg_temp.report(n, 1) from generate_series(20, 22) n;
select pg_temp.flag_by(3, 20);
select pg_temp.flag_by(4, 20);
select is(pg_temp.hidden(20), false, '2 denuncias no ocultan');
select pg_temp.flag_by(5, 20);
select is(pg_temp.hidden(20), true, 'la 3.ª oculta');
select is((select hidden_reason from reports where id = pg_temp.r(20)), 'flags', 'motivo: denuncias');
select is((select count(*)::int from get_report(pg_temp.r(20))), 0, 'oculto: fuera de get_report');
-- Las denuncias a una solicitud de contacto no suman al aviso.
select pg_temp.as(10);
select pg_temp.ask(21);
select pg_temp.as(1);
insert into flags (target_type, target_id, reason) values ('contact_request', pg_temp.req(10, 21), 'acoso');
select pg_temp.admin();
select pg_temp.flag_by(3, 21);
select pg_temp.flag_by(4, 21);
select is(pg_temp.hidden(21), false, '2 denuncias del aviso y 1 de una solicitud no ocultan');
-- Una cuenta borrada ya no suma.
select pg_temp.flag_by(11, 22);
select pg_temp.flag_by(12, 22);
delete from auth.users where id = pg_temp.u(12);
select pg_temp.flag_by(13, 22);
select is(pg_temp.hidden(22), false, 'la denuncia de una cuenta borrada no cuenta');
select pg_temp.flag_by(14, 22);
select is(pg_temp.hidden(22), true, 'con 3 cuentas vivas se oculta');
-- Una cuenta suspendida tampoco suma.
select pg_temp.report(24, 1);
select pg_temp.flag_by(24, 24);
select pg_temp.flag_by(25, 24);
select private.suspend_user(pg_temp.u(24));
select pg_temp.flag_by(26, 24);
select is(pg_temp.hidden(24), false, 'la denuncia de una cuenta suspendida no cuenta');
select is((select count(*)::int from flags where target_id = pg_temp.r(24)), 3, 'pero la denuncia sigue ahí');
select pg_temp.flag_by(29, 24);
select is(pg_temp.hidden(24), true, 'con 3 cuentas sin suspender se oculta');

-- Aviso oculto: el autor lo lee, no lo toca --------------------------------------------------------
select pg_temp.report(30, 1);
select pg_temp.original(1, n) from generate_series(1, 3) n;
select pg_temp.as(1);
insert into report_attributes (report_id, size) values (pg_temp.r(30), 'small');
select lives_ok($$insert into report_photos (report_id, position, storage_path) values (pg_temp.r(30), 0, pg_temp.path(1, 1))$$,
  'visible: el autor agrega fotos');
select pg_temp.as(2);
select pg_temp.ask(30);
select pg_temp.as(8);
select pg_temp.ask(30);
select pg_temp.as(1);
select is(respond_contact_request(pg_temp.req(8, 30), true), true, 'visible: responde');
select pg_temp.admin();
select pg_temp.flag_by(3, 30);
select pg_temp.flag_by(4, 30);
select pg_temp.flag_by(5, 30);
select pg_temp.as(1);
select is((select hidden_at is not null from reports where id = pg_temp.r(30)), true, 'oculto: el autor lee hidden_at');
select is_empty($$update reports set name = 'Otro' where id = pg_temp.r(30) returning 1$$, 'oculto: no edita');
select is_empty($$update reports set status = 'reunited' where id = pg_temp.r(30) returning 1$$, 'oculto: no cambia el estado');
select is_empty($$update report_attributes set size = 'large' where report_id = pg_temp.r(30) returning 1$$, 'oculto: no cambia atributos');
select throws_ok($$insert into report_photos (report_id, position, storage_path) values (pg_temp.r(30), 1, pg_temp.path(1, 2))$$,
  '42501', null, 'oculto: no agrega fotos');
select is_empty($$delete from report_photos where report_id = pg_temp.r(30) returning id$$, 'oculto: no quita fotos');
select is_empty($$delete from reports where id = pg_temp.r(30) returning id$$, 'oculto: no lo borra');
select is(respond_contact_request(pg_temp.req(2, 30), true), false, 'oculto: no acepta solicitudes');
select is(respond_contact_request(pg_temp.req(2, 30), false), false, 'oculto: tampoco las rechaza');
select results_eq($$select (select count(*)::int from report_photos), (select count(*)::int from report_attributes),
  (select count(*)::int from contact_requests where report_id = pg_temp.r(30))$$,
  $$values (1, 1, 2)$$, 'oculto: el autor sigue leyendo fotos, atributos y solicitudes');
select pg_temp.as(8);
select is(contact_whatsapp(pg_temp.req(8, 30)), null, 'oculto: no se entrega el WhatsApp');
select pg_temp.admin();
select is((select deleted_at from reports where id = pg_temp.r(30)), null, 'oculto: sigue sin borrar');
insert into reports (id, author_id, kind, location, seen_at, hidden_at)
values (pg_temp.r(31), pg_temp.u(1), 'lost', st_makepoint(-66.157, -17.39)::geography, now(), now());
select pg_temp.as(1);
select throws_ok($$insert into report_attributes (report_id, size) values (pg_temp.r(31), 'small')$$, '42501', null,
  'oculto: no agrega atributos');
select is((select hidden_reason from reports where id = pg_temp.r(31)), 'moderation', 'oculto a mano: motivo moderación, y el autor lo lee');
select pg_temp.admin();

-- Restaurar: no se vuelve a ocultar solo --------------------------------------------------------------
select private.restore_report(pg_temp.r(30));
select results_eq($$select hidden_at is not null, hidden_reason, restored_at is not null from reports where id = pg_temp.r(30)$$,
  $$values (false, null::text, true)$$, 'restaurado: visible, sin motivo y marcado');
select pg_temp.as(1);
select is(respond_contact_request(pg_temp.req(2, 30), true), true, 'restaurado: vuelve a responder');
-- El tamaño, no el texto: cambiar el texto quitaría la marca (se prueba más abajo).
select isnt_empty($$update report_attributes set size = 'large' where report_id = pg_temp.r(30) returning 1$$, 'restaurado: vuelve a editar');
select pg_temp.as(3);
select throws_ok($$select pg_temp.flag(30)$$, '23505', null, 'quien ya denunció no denuncia otra vez');
select pg_temp.admin();
select pg_temp.flag_by(6, 30);
select pg_temp.flag_by(8, 30);
select pg_temp.flag_by(9, 30);
select is(pg_temp.hidden(30), false, 'restaurado: 3 denuncias nuevas ya no lo ocultan');
select results_eq($$select flags, hidden_at is not null, restored_at is not null from private.moderation_queue where target_id = pg_temp.r(30)$$,
  $$values (3, false, true)$$, 'las nuevas quedan en la cola');
-- La purga se lleva las denuncias viejas; la marca está en el aviso.
update flags set created_at = now() - interval '91 days' where target_id = pg_temp.r(30);
select private.purge_expired();
select is((select count(*)::int from flags where target_id = pg_temp.r(30)), 0, 'purgadas');
select pg_temp.flag_by(13, 30);
select pg_temp.flag_by(14, 30);
select pg_temp.flag_by(15, 30);
select is(pg_temp.hidden(30), false, 'tras la purga sigue sin ocultarse solo');
-- Descartar las denuncias de un aviso visible no es restaurarlo: sigue pudiendo ocultarse.
select pg_temp.report(23, 1);
select pg_temp.flag_by(3, 23);
select pg_temp.flag_by(4, 23);
select private.restore_report(pg_temp.r(23));
select is((select restored_at from reports where id = pg_temp.r(23)), null, 'descartar no marca el aviso');
select pg_temp.flag_by(5, 23);
select pg_temp.flag_by(6, 23);
select is(pg_temp.hidden(23), false, 'las descartadas no cuentan');
select pg_temp.flag_by(8, 23);
select is(pg_temp.hidden(23), true, 'con 3 nuevas se oculta');

-- La marca cubre solo lo revisado: cambiar texto, raza o sumar fotos la borra ----------------------------
create function pg_temp.restored(n int) returns void language sql as $$
  select pg_temp.report(n, 1);
  update reports set hidden_at = now() where id = pg_temp.r(n);
  select private.restore_report(pg_temp.r(n)) $$;
create function pg_temp.marked(n int) returns boolean language sql as $$
  select restored_at is not null from reports where id = pg_temp.r(n) $$;
select pg_temp.restored(n) from generate_series(120, 125) n;
insert into report_attributes (report_id, size) values (pg_temp.r(123), 'small');
select pg_temp.original(1, 10);
select pg_temp.as(1);
update reports set name = name, status = 'closed' where id = pg_temp.r(120);
update reports set status = 'active' where id = pg_temp.r(120);
update report_attributes set size = 'large' where report_id = pg_temp.r(123);
insert into report_attributes (report_id, size) values (pg_temp.r(124), 'small');
select pg_temp.admin();
select results_eq($$select pg_temp.marked(n) from unnest(array[120, 123, 124]) n$$, array[true, true, true],
  'repetir el texto, cambiar estado o tamaño, o agregar atributos sin raza no borra la marca');
select pg_temp.as(1);
update reports set name = 'Otro nombre' where id = pg_temp.r(120);
update reports set description = 'Otra' where id = pg_temp.r(121);
update reports set verification_question = '¿Otra?' where id = pg_temp.r(122);
update report_attributes set breed_guess = 'otra' where report_id = pg_temp.r(123);
insert into report_attributes (report_id, breed_guess) values (pg_temp.r(125), 'otra');
insert into report_photos (report_id, position, storage_path) values (pg_temp.r(124), 0, pg_temp.path(1, 10));
select pg_temp.admin();
select is(pg_temp.marked(120), false, 'cambiar el nombre borra la marca');
select is(pg_temp.marked(121), false, 'la descripción también');
select is(pg_temp.marked(122), false, 'la pregunta también');
select is(pg_temp.marked(123), false, 'cambiar la raza también');
select is(pg_temp.marked(125), false, 'agregar la raza también');
select is(pg_temp.marked(124), false, 'agregar una foto también');
select pg_temp.flag_by(3, 120);
select pg_temp.flag_by(4, 120);
select pg_temp.flag_by(5, 120);
select is(pg_temp.hidden(120), true, 'y 3 denuncias nuevas vuelven a ocultarlo');

-- "¿Es él?" sobre un perdido oculto, borrado o con la cuenta suspendida ----------------------------------
select pg_temp.report(n, 1) from generate_series(130, 132) n;
select pg_temp.report(133, 15, 'sighted');
insert into matches (id, lost_report_id, other_report_id, score)
select pg_temp.r(n + 100), pg_temp.r(n), pg_temp.r(133), 0.7 from generate_series(130, 132) n;
update reports set hidden_at = now() where id = pg_temp.r(131);
update reports set deleted_at = now(), status = 'closed' where id = pg_temp.r(132);
select pg_temp.as(1);
select is(decide_match(pg_temp.r(231), false), false, 'perdido oculto: no decide');
select is(decide_match(pg_temp.r(232), false), false, 'perdido borrado: no decide');
select pg_temp.admin();
update auth.users set banned_until = now() + interval '1 day' where id = pg_temp.u(1);
select pg_temp.as(1);
select is(decide_match(pg_temp.r(230), false), false, 'suspendida: no decide');
select pg_temp.admin();
update auth.users set banned_until = now() - interval '1 second' where id = pg_temp.u(1);
select pg_temp.as(1);
select is(decide_match(pg_temp.r(230), false), true, 'visible y sin suspender: decide');
select pg_temp.admin();

-- Suspensión del autor puesta solo en Auth (sin suspend_user) --------------------------------------------
select pg_temp.report(134, 1);
select pg_temp.as(28);
select pg_temp.ask(134);
select pg_temp.as(29);
select pg_temp.ask(134);
select pg_temp.as(1);
select respond_contact_request(pg_temp.req(28, 134), true);
select pg_temp.admin();
update auth.users set banned_until = now() + interval '1 day' where id = pg_temp.u(1);
select pg_temp.as(28);
select is(contact_whatsapp(pg_temp.req(28, 134)), null, 'autor suspendido: no se entrega su WhatsApp');
select pg_temp.as(1);
select is(respond_contact_request(pg_temp.req(29, 134), true), false, 'ni responde, aunque el aviso siga visible');
select pg_temp.admin();
update auth.users set banned_until = null where id = pg_temp.u(1);
select pg_temp.as(28);
select is(contact_whatsapp(pg_temp.req(28, 134)), '+59100000061', 'sin suspensión: se entrega');
select pg_temp.as(1);
select is(respond_contact_request(pg_temp.req(29, 134), true), true, 'y responde');
select pg_temp.admin();

-- Borrar un aviso con pruebas ----------------------------------------------------------------------
select pg_temp.report(40, 1); -- con solicitudes
select pg_temp.report(41, 1, 'sighted'); -- solo denuncia
select pg_temp.report(42, 1); -- sin nada
select pg_temp.report(43, 1); -- reunido con solicitud
select pg_temp.report(44, 15, 'sighted'); -- candidato de 40
update reports set client_ref = 'd6000000-0000-4000-8000-000000000040' where id = pg_temp.r(40);
insert into report_attributes (report_id, size) values (pg_temp.r(40), 'small');
select pg_temp.done_photo(40, 'tr-pub40');
select pg_temp.done_photo(44, 'tr-pub44');
select pg_temp.report(45, 1); -- denunciado antes de borrarlo, con foto
select pg_temp.done_photo(45, 'tr-pub45');
select is((select count(*)::int from private.match_reports(pg_temp.r(44))), 2, 'antes de borrar: hay coincidencias');
select pg_temp.as(2);
select pg_temp.ask(40);
select pg_temp.ask(43);
select throws_ok($$select report_snapshot from contact_requests$$, '42501', null, 'quien pide no lee la copia');
select pg_temp.as(1);
select throws_ok($$select report_snapshot from contact_requests$$, '42501', null, 'el autor tampoco');
select throws_ok($$insert into contact_requests (report_id, message, report_snapshot) values (pg_temp.r(40), 'x', '{}')$$,
  '42501', null, 'nadie la escribe');
update reports set name = 'Editado', description = 'Vaciado' where id = pg_temp.r(40);
select respond_contact_request(pg_temp.req(2, 40), true);
update reports set status = 'reunited' where id = pg_temp.r(43);
select pg_temp.admin();
select is((select report_snapshot from contact_requests where id = pg_temp.req(2, 40)),
  '{"name": "Aviso 40", "description": null, "verification_question": null, "kind": "lost"}'::jsonb,
  'la copia guarda solo el texto que se vio al pedir');
select pg_temp.flag_by(3, 41);
select pg_temp.flag_by(3, 45);
select ok(not (select target_snapshot ? 'original' from flags where target_id = pg_temp.r(41)), 'quien no pidió contacto no suma original');
select pg_temp.as(2);
select is(contact_whatsapp(pg_temp.req(2, 40)), '+59100000061', 'antes de borrar: recibe el WhatsApp');
select pg_temp.as(8);
select is_empty($$delete from reports where id = pg_temp.r(40) returning id$$, 'un tercero no lo borra');
select pg_temp.admin();
select is((select deleted_at from reports where id = pg_temp.r(40)), null, 'un tercero no lo marca como borrado');
select pg_temp.as(1);
select is_empty($$delete from reports where client_ref = 'd6000000-0000-4000-8000-000000000040' returning id$$,
  'con solicitudes: el DELETE del autor no devuelve filas');
select is_empty($$delete from reports where id = pg_temp.r(41) returning id$$, 'solo con denuncia: tampoco');
select results_eq($$delete from reports where id = pg_temp.r(42) returning id$$, $$select pg_temp.r(42)$$, 'sin pruebas: se borra de verdad');
select is_empty($$delete from reports where id = pg_temp.r(43) returning id$$, 'reunido con solicitud: tampoco');
select is_empty($$delete from reports where id = pg_temp.r(45) returning id$$, 'denunciado con foto: tampoco');
select is((select count(*)::int from reports where id in (pg_temp.r(40), pg_temp.r(41), pg_temp.r(43))), 0, 'el autor ya no los ve');
select results_eq($$select (select count(*)::int from report_attributes where report_id = pg_temp.r(40)),
  (select count(*)::int from report_photos where report_id = pg_temp.r(40)),
  (select count(*)::int from contact_requests where report_id = pg_temp.r(40))$$,
  $$values (0, 0, 0)$$, 'ni sus atributos, fotos ni solicitudes');
select is_empty($$update reports set status = 'active' where id = pg_temp.r(40) returning 1$$, 'no se reabre');
select is((select count(*)::int from report_matches(pg_temp.r(40))), 0, 'sin coincidencias para su autor');
select throws_ok($$insert into report_attributes (report_id, size) values (pg_temp.r(41), 'small')$$, '42501', null,
  'borrado: no agrega atributos');
select throws_ok($$insert into report_photos (report_id, position, storage_path) values (pg_temp.r(41), 0, pg_temp.path(1, 3))$$,
  '42501', null, 'borrado: no agrega fotos');
select is(respond_contact_request(pg_temp.req(2, 43), true), false, 'borrado: no responde la solicitud pendiente');
select pg_temp.as(2);
select is((select count(*)::int from contact_requests where report_id = pg_temp.r(40)), 1, 'quien pidió sigue viendo su solicitud');
select is(contact_whatsapp(pg_temp.req(2, 40)), null, 'pero ya no recibe el WhatsApp');
select lives_ok($$select pg_temp.flag(40)$$, 'y puede denunciarlo');
select pg_temp.as(8);
select throws_ok($$select pg_temp.flag(40)$$, 'P0001', 'flag not allowed', 'un tercero ya no lo puede denunciar');
select throws_ok($$select pg_temp.ask(40)$$, '42501', null, 'ni pedir contacto');
select pg_temp.as(0);
select is((select count(*)::int from get_report(pg_temp.r(40))), 0, 'fuera de get_report');
select is((select count(*)::int from search_reports(-17.3955, -66.1575, 1000) where id = pg_temp.r(40)), 0, 'fuera de las búsquedas');
select pg_temp.admin();
select results_eq($$select id, deleted_at is not null, status::text, client_ref from reports
  where id in (pg_temp.r(40), pg_temp.r(41), pg_temp.r(42), pg_temp.r(43)) order by 1$$,
  $$values (pg_temp.r(40), true, 'closed', null::uuid), (pg_temp.r(41), true, 'closed', null),
    (pg_temp.r(43), true, 'reunited', null)$$, 'las filas quedan, sin estar activas; la sin pruebas no');
select is((select count(*)::int from report_photos where report_id in (pg_temp.r(40), pg_temp.r(45))), 0, 'sus fotos se borran');
select is((select count(*)::int from storage_deletions where public_path in ('tr-pub40', 'tr-pub45')), 2, 'van a la cola de Storage');
select results_eq($$select name from storage_cleanup() where name in ('tr-pub40', 'tr-pub45')$$, $$values ('tr-pub40')$$,
  'la limpieza borra la no citada y conserva la de la denuncia');
select results_eq($$select target_snapshot ->> 'name', target_snapshot -> 'original' ->> 'name', target_snapshot -> 'photos'
  from flags where target_id = pg_temp.r(40)$$, $$values ('Editado', 'Aviso 40', '[]'::jsonb)$$,
  'la denuncia de quien pidió trae el texto original');
select throws_ok($$update reports set status = 'active' where id = pg_temp.r(40)$$, '23514', null, 'ni el dueño de la base lo reactiva');
select is((select count(*)::int from private.match_reports(pg_temp.r(44))), 0, 'no genera coincidencias');
select pg_temp.original(1, 4);
select pg_temp.as(1);
select isnt((select publish_report('d6000000-0000-4000-8000-000000000040', 'lost', -17.39, -66.15, now(), array[pg_temp.path(1, 4)])),
  pg_temp.r(40), 'publicar otra vez con el mismo client_ref crea un aviso nuevo');
select pg_temp.admin();

-- Borrar la cuenta ----------------------------------------------------------------------------------
select pg_temp.report(50, 16); -- de la cuenta que se va
select pg_temp.report(51, 16); -- ya borrado con pruebas
select pg_temp.report(52, 1); -- ajeno: la cuenta que se va pide contacto y denuncia
insert into report_attributes (report_id, size) values (pg_temp.r(50), 'small');
select pg_temp.done_photo(50, 'tr-pub50');
select pg_temp.original(16, n, '25 hours') from generate_series(1, 2) n; -- subidos y nunca publicados
select pg_temp.as(16);
select pg_temp.ask(52);
select pg_temp.flag(52);
select pg_temp.as(17);
select pg_temp.ask(51);
select pg_temp.ask(50);
select pg_temp.as(16);
delete from reports where id = pg_temp.r(51);
select pg_temp.admin();
insert into zone_subscriptions (user_id, center) values (pg_temp.u(16), st_makepoint(-66.157, -17.39)::geography);
insert into devices (user_id, expo_push_token, platform) values (pg_temp.u(16), 'tr-token', 'android');
select pg_temp.flag_by(3, 50);
select is((select deleted_at is not null from reports where id = pg_temp.r(51)), true, 'previo: 51 quedó como prueba');
select pg_temp.as(16);
select lives_ok($$select delete_account()$$, 'borra su cuenta');
select pg_temp.admin();
select is((select (select count(*) from auth.users where id = u) + (select count(*) from profiles where id = u)
  + (select count(*) from reports where author_id = u) + (select count(*) from contact_requests where requester_id = u or report_id in (pg_temp.r(50), pg_temp.r(51)))
  + (select count(*) from zone_subscriptions where user_id = u) + (select count(*) from devices where user_id = u)
  + (select count(*) from private.quota where user_id = u) + (select count(*) from report_photos where report_id = pg_temp.r(50))
  + (select count(*) from report_attributes where report_id = pg_temp.r(50))
  from pg_temp.u(16) u)::int, 0, 'no queda usuario, perfil, avisos (ni los de prueba), solicitudes, zona, dispositivos ni topes');
select is((select count(*)::int from storage_deletions where public_path = 'tr-pub50'), 1, 'sus fotos van a la cola de borrado');
select results_eq($$select reporter_id, target_snapshot ->> 'name', target_snapshot -> 'photos' from flags
  where target_id in (pg_temp.r(50), pg_temp.r(52)) order by target_id$$,
  $$values (pg_temp.u(3), 'Aviso 50', '["tr-pub50"]'::jsonb), (null::uuid, 'Aviso 52', '[]')$$,
  'las denuncias sobreviven con su copia');
select results_eq($$select name from storage_cleanup() where name like pg_temp.u(16) || '/%' order by 1$$,
  $$select pg_temp.path(16, n) from generate_series(1, 2) n$$, 'los originales nunca publicados los toma la limpieza');
select is((select count(*)::int from storage_cleanup() where name = 'tr-pub50'), 0, 'la foto citada en una denuncia se conserva');
select pg_temp.as(16);
select throws_ok($$insert into reports (kind, location, seen_at) values ('sighted', st_makepoint(-66.157, -17.39)::geography, now())$$,
  '23503', null, 'con el token que le queda no publica');
select pg_temp.as(7, true);
insert into reports (kind, location, seen_at) values ('sighted', st_makepoint(-66.157, -17.39)::geography, now());
select lives_ok($$select delete_account()$$, 'la sesión anónima también');
select pg_temp.admin();
select is((select (select count(*) from auth.users where id = pg_temp.u(7))
  + (select count(*) from reports where author_id = pg_temp.u(7)))::int, 0, 'sin usuario ni avisos');
select isnt_empty($$select 1 from reports where author_id = pg_temp.u(1)$$, 'lo de los demás sigue');

-- `original` es el texto que vio quien denuncia, no el de otra persona ----------------------------------
select pg_temp.report(135, 1);
select pg_temp.as(25);
select pg_temp.ask(135);
select pg_temp.admin();
update reports set name = 'Segunda versión' where id = pg_temp.r(135);
select pg_temp.as(26);
select pg_temp.ask(135);
select pg_temp.admin();
select pg_temp.flag_by(26, 135);
select pg_temp.flag_by(27, 135); -- nunca pidió contacto
select results_eq($$select reporter_id, target_snapshot -> 'original' ->> 'name' from flags where target_id = pg_temp.r(135) order by 1$$,
  $$values (pg_temp.u(26), 'Segunda versión'), (pg_temp.u(27), null)$$, 'cada denuncia lleva solo lo que vio su autor');

-- Retención: 90 días ----------------------------------------------------------------------------
select pg_temp.report(n, 1) from generate_series(60, 62) n;
select pg_temp.done_photo(60, 'tr-pub60');
select pg_temp.done_photo(61, 'tr-pub61');
select pg_temp.flag_by(18, 60);
select pg_temp.flag_by(18, 61);
update flags set created_at = now() - interval '91 days' where target_id = pg_temp.r(60);
update flags set created_at = now() - interval '89 days' where target_id = pg_temp.r(61);
update reports set deleted_at = now() - interval '91 days', status = 'closed' where id = pg_temp.r(60);
update reports set deleted_at = now() - interval '89 days', status = 'closed' where id = pg_temp.r(61);
alter table reports disable trigger reports_before_write;
update reports set created_at = now() - interval '200 days' where id = pg_temp.r(62);
alter table reports enable trigger reports_before_write;
select pg_temp.report(n, 1) from generate_series(63, 64) n;
select pg_temp.flag_by(18, 63); -- sin revisar, aviso oculto
select pg_temp.flag_by(18, 64); -- revisada, aviso oculto
update reports set hidden_at = now() where id in (pg_temp.r(63), pg_temp.r(64));
update flags set reviewed_at = now() where target_id = pg_temp.r(64);
update flags set created_at = now() - interval '91 days' where target_id in (pg_temp.r(63), pg_temp.r(64));
select private.purge_expired();
select results_eq($$select target_id from flags where target_id in (pg_temp.r(63), pg_temp.r(64))$$,
  $$values (pg_temp.r(63))$$, 'sin revisar sobre un aviso oculto no se purga; la revisada sí');
select results_eq($$select id from reports where id in (pg_temp.r(60), pg_temp.r(61), pg_temp.r(62)) order by 1$$,
  $$values (pg_temp.r(61)), (pg_temp.r(62))$$, 'purga el borrado de 91 días; el de 89 y el nunca borrado quedan');
select results_eq($$select target_id from flags where target_id in (pg_temp.r(60), pg_temp.r(61))$$,
  $$values (pg_temp.r(61))$$, 'purga la denuncia de 91 días; la de 89 queda');
select results_eq($$select name from storage_cleanup() where name in ('tr-pub60', 'tr-pub61')$$,
  $$values ('tr-pub60')$$, 'la foto sin aviso ni denuncia se borra');

-- Lo retirado: 90 días desde el retiro -----------------------------------------------------------------
select pg_temp.report(n, 1) from generate_series(65, 66) n;
select pg_temp.flag_by(18, 65);
select pg_temp.flag_by(18, 66);
update reports set hidden_at = now() - interval '200 days' where id in (pg_temp.r(65), pg_temp.r(66));
select private.confirm_removal(pg_temp.r(n)) from generate_series(65, 66) n;
select private.purge_expired();
select is((select count(*)::int from reports where id in (pg_temp.r(65), pg_temp.r(66))), 2,
  'los 90 días cuentan desde el retiro, no desde que se ocultó');
update reports set hidden_at = now() - interval '91 days' where id = pg_temp.r(65);
update reports set hidden_at = now() - interval '89 days' where id = pg_temp.r(66);
select is((select hidden_reason from reports where id = pg_temp.r(65)), 'removed', 'tocar hidden_at no deshace un retiro');
update flags set reviewed_at = null where target_id = pg_temp.r(65); -- ni una sin revisar lo retiene
select private.purge_expired();
select results_eq($$select id from reports where id in (pg_temp.r(65), pg_temp.r(66))$$, $$values (pg_temp.r(66))$$,
  'retirado hace 91 días: se purga; el de 89 queda');
select results_eq($$select target_id from flags where target_id in (pg_temp.r(65), pg_temp.r(66))$$, $$values (pg_temp.r(66))$$,
  'con sus denuncias');

-- Moderación ---------------------------------------------------------------------------------------
delete from flags;
select pg_temp.report(n, 1) from generate_series(70, 72) n;
select pg_temp.done_photo(71, 'tr-pub71');
select pg_temp.flag_by(19, 70);
select pg_temp.flag_by(20, 70);
select pg_temp.flag_by(19, 71);
select pg_temp.flag_by(20, 71);
select pg_temp.flag_by(21, 71);
update reports set hidden_at = now() where id = pg_temp.r(72); -- oculto sin denuncias
select results_eq($$select target_id, author_id, hidden_reason, flags, cardinality(reasons),
    (select array_agg(x order by x) from unnest(reporters) x)
  from private.moderation_queue where target_id in (pg_temp.r(70), pg_temp.r(71), pg_temp.r(72))$$,
  $$values (pg_temp.r(71), pg_temp.u(1), 'flags', 3, 3, array[pg_temp.u(19), pg_temp.u(20), pg_temp.u(21)]),
    (pg_temp.r(72), pg_temp.u(1), 'moderation', 0, null::int, null::uuid[]),
    (pg_temp.r(70), pg_temp.u(1), null, 2, 2, array[pg_temp.u(19), pg_temp.u(20)])$$,
  'cola: ocultos primero (también sin denuncias), con cantidad, motivos y quién denunció');
select private.restore_report(pg_temp.r(70)); -- sin estar oculto: descarta las denuncias
select private.confirm_removal(pg_temp.r(71));
select private.restore_report(pg_temp.r(72));
select is_empty($$select 1 from private.moderation_queue where target_id in (pg_temp.r(70), pg_temp.r(71), pg_temp.r(72))$$,
  'lo moderado y lo retirado salen de la cola');
select results_eq($$select hidden_reason, (select count(*)::int from report_photos where report_id = r.id)
  from reports r where id = pg_temp.r(71)$$, $$values ('removed', 0)$$, 'retiro: queda oculto y sin fotos');
select results_eq($$select name from storage_cleanup() where name = 'tr-pub71'$$, $$values ('tr-pub71')$$,
  'retiro: la foto se borra aunque la citara una denuncia');
select is((select count(*)::int from flags where target_id = pg_temp.r(71) and target_snapshot ->> 'name' = 'Aviso 71'
  and not target_snapshot ? 'photos'), 3, 'retiro: la copia conserva el texto');
select throws_ok($$select private.restore_report(gen_random_uuid())$$, 'P0002', 'report not found', 'restaurar lo que no existe falla');
select throws_ok($$select private.confirm_removal(gen_random_uuid())$$, 'P0002', 'report not found', 'retirar lo que no existe falla');
select throws_ok($$select private.suspend_user(gen_random_uuid())$$, 'P0002', 'user not found', 'suspender a quien no existe falla');
select throws_ok($$select private.unsuspend_user(gen_random_uuid())$$, 'P0002', 'user not found', 'levantar a quien no existe falla');

-- Suspender a quien pide contacto ------------------------------------------------------------------
select pg_temp.report(n, 1) from generate_series(81, 82) n;
select pg_temp.as(27);
select pg_temp.ask(81);
select pg_temp.ask(82);
select pg_temp.as(28);
select pg_temp.ask(81);
select pg_temp.as(1);
select respond_contact_request(pg_temp.req(27, 82), true);
select pg_temp.as(27);
select is(contact_whatsapp(pg_temp.req(27, 82)), '+59100000061', 'antes de suspender: recibe el WhatsApp');
select pg_temp.admin();
select private.suspend_user(pg_temp.u(27));
select pg_temp.as(27);
select is(contact_whatsapp(pg_temp.req(27, 82)), null, 'suspendida: ni el de una solicitud ya aceptada');
select pg_temp.admin();
select results_eq($$select status::text from contact_requests
  where id in (pg_temp.req(27, 81), pg_temp.req(27, 82), pg_temp.req(28, 81))
  order by (requester_id = pg_temp.u(28)), report_id$$,
  $$values ('declined'), ('accepted'), ('pending')$$, 'sus pendientes se rechazan; la aceptada y las ajenas no cambian');
select private.unsuspend_user(pg_temp.u(27));
select pg_temp.as(27);
select is(contact_whatsapp(pg_temp.req(27, 82)), '+59100000061', 'levantada: la aceptada vuelve a dar el número');
select pg_temp.admin();

-- Suspender a quien publica -------------------------------------------------------------------------
select pg_temp.report(n, 22) from generate_series(83, 90) n;
select pg_temp.original(22, 1);
update profiles set whatsapp = '+59100000062' where id = pg_temp.u(22);
select pg_temp.as(23);
select pg_temp.ask(83);
select pg_temp.ask(n) from generate_series(85, 87) n;
select pg_temp.as(25);
select pg_temp.ask(n) from generate_series(85, 87) n;
select pg_temp.as(26);
select pg_temp.ask(n) from generate_series(85, 87) n;
select pg_temp.as(22);
select respond_contact_request(pg_temp.req(23, 83), true);
select pg_temp.admin();
select pg_temp.flag_by(3, 84); -- 84: oculto por denuncias antes de suspender
select pg_temp.flag_by(4, 84);
select pg_temp.flag_by(5, 84);
update reports set hidden_at = now() where id = pg_temp.r(85); -- 85: oculto por moderación
select private.confirm_removal(pg_temp.r(86)); -- 86: retirado antes
select private.suspend_user(pg_temp.u(22));
select ok((select banned_until > now() + interval '99 years' from auth.users where id = pg_temp.u(22)), 'suspendida en Auth');
select results_eq($$select id, hidden_reason from reports where author_id = pg_temp.u(22) order by id$$,
  $$values (pg_temp.r(83), 'suspension'), (pg_temp.r(84), 'flags'), (pg_temp.r(85), 'moderation'), (pg_temp.r(86), 'removed'),
    (pg_temp.r(87), 'suspension'), (pg_temp.r(88), 'suspension'), (pg_temp.r(89), 'suspension'), (pg_temp.r(90), 'suspension')$$,
  'se ocultan los visibles; los demás conservan su motivo');
select private.restore_report(pg_temp.r(89)); -- 89: restaurado con su autor suspendido
select results_eq($$select hidden_at is not null, hidden_reason from reports where id = pg_temp.r(89)$$,
  $$values (true, 'suspension')$$, 'restaurar con el autor suspendido lo deja oculto por la suspensión');
update reports set hidden_at = clock_timestamp() where id = pg_temp.r(90); -- 90: ocultado a mano encima
select is((select hidden_reason from reports where id = pg_temp.r(90)), 'moderation', 'ocultar a mano encima cambia el motivo');
select is_empty($$select 1 from private.moderation_queue where target_id in (pg_temp.r(83), pg_temp.r(89))$$,
  'lo oculto por suspensión sin denuncias abiertas no llena la cola');
select is(pg_temp.hidden(81), false, 'los de otros no');
select private.confirm_removal(pg_temp.r(88)); -- 88: retirado durante la suspensión
select pg_temp.flag_by(23, 87); -- 87: 3 denuncias durante la suspensión
select pg_temp.flag_by(25, 87);
select pg_temp.flag_by(26, 87);
select pg_temp.flag_by(u, n) from unnest(array[23, 25, 26]) u, generate_series(85, 86) n; -- no pisan el motivo
select is((select count(*)::int from private.moderation_queue where target_id in (pg_temp.r(85), pg_temp.r(86), pg_temp.r(87))), 3,
  'con denuncias abiertas sí están en la cola');
select pg_temp.as(23);
select is(contact_whatsapp(pg_temp.req(23, 83)), null, 'no se entrega su WhatsApp');
select pg_temp.as(22);
select is((select hidden_reason from reports where id = pg_temp.r(83)), 'suspension', 'el autor lee por qué está oculto');
select throws_ok($$select publish_report(gen_random_uuid(), 'lost', -17.39, -66.15, now(), array[pg_temp.path(22, 1)])$$,
  'KR008', 'account suspended', 'con el token vigente no publica');
select throws_ok($$select pg_temp.ask(81)$$, 'KR008', null, 'ni pide contacto');
select throws_ok($$select pg_temp.flag(81)$$, 'KR008', null, 'ni denuncia');
select throws_ok($$select delete_account()$$, 'KR008', null, 'ni borra la cuenta para volver a entrar');
select pg_temp.admin();
select private.unsuspend_user(pg_temp.u(22));
select is((select banned_until from auth.users where id = pg_temp.u(22)), null, 'suspensión levantada');
select results_eq($$select id, hidden_reason from reports where author_id = pg_temp.u(22) order by id$$,
  $$values (pg_temp.r(83), null::text), (pg_temp.r(84), 'flags'), (pg_temp.r(85), 'moderation'), (pg_temp.r(86), 'removed'),
    (pg_temp.r(87), 'flags'), (pg_temp.r(88), 'removed'), (pg_temp.r(89), null), (pg_temp.r(90), 'moderation')$$,
  'vuelve solo lo que ocultó la suspensión: ni denunciado, ni moderado, ni retirado');
select pg_temp.as(22);
select lives_ok($$select pg_temp.ask(81)$$, 'levantada: vuelve a pedir contacto');
select pg_temp.admin();

select * from finish();
rollback;
