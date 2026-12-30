-- app_v1: publicar, seen_since, closed_at, coincidencias del dueño y lectura de "Mis avisos".
-- Por rol: anon, sesión anónima, cuenta, tercero y autor. Plan: docs/plan-app-m2.md.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(129);
-- Los ayudantes pg_temp corren también como anon y authenticated (se deshace con el rollback).
alter default privileges grant execute on functions to public;
set constraints all immediate; -- el trigger diferido de reapertura no deja ALTER TABLE después

create function pg_temp.u(n int) returns uuid language sql immutable as $$
  select ('b5000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.r(n int) returns uuid language sql immutable as $$
  select ('c5000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.ref(n int) returns uuid language sql immutable as $$
  select ('d5000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
-- Original subido por el usuario n.
create function pg_temp.path(n int, k int) returns text language sql immutable as $$
  select pg_temp.u(n) || '/' || ('e5000000-0000-4000-8000-' || lpad(k::text, 12, '0')) || '.jpg' $$;
create function pg_temp.paths(n int, a int, b int) returns text[] language sql immutable as $$
  select array(select pg_temp.path(n, k) from generate_series(a, b) k) $$;
-- Cambiar de rol: 0 = anon sin sesión; anon_session = sesión anónima.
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
create function pg_temp.publish(ref int, kind report_kind, paths text[]) returns uuid language sql as $$
  select public.publish_report(pg_temp.ref(ref), kind, -17.3938, -66.1570, now() - interval '1 hour', paths) $$;
create function pg_temp.quota(n int) returns int language sql as $$
  select coalesce((select cardinality(recent) from private.quota where user_id = pg_temp.u(n) and action = 'reports'), 0) $$;
create function pg_temp.set_quota(n int, slots int) returns void language sql as $$
  insert into private.quota (user_id, action, recent) values (pg_temp.u(n), 'reports', array_fill(now(), array[slots]))
  on conflict (user_id, action) do update set recent = excluded.recent $$;

insert into auth.users (id, instance_id, aud, role, email, is_anonymous)
select pg_temp.u(n), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  'app' || n || '@example.com', n = 3
from generate_series(1, 40) n;
delete from reports; -- fuera el seed
delete from storage_deletions;
insert into storage.objects (bucket_id, name, owner_id)
select 'originals', pg_temp.path(n, k), pg_temp.u(n)::text from unnest(array[1, 2, 3, 5]) n, generate_series(1, 30) k;

-- Grants -------------------------------------------------------------------------------------------
select is((select prosecdef from pg_proc where oid = 'public.publish_report(uuid,report_kind,double precision,double precision,timestamptz,text[],text,text,text,dog_size,dog_sex,dog_color[],boolean,text)'::regprocedure),
  false, 'publish_report es security invoker: valen la RLS y el tope');
select is(to_regprocedure('public.search_reports(double precision,double precision,integer,report_kind[],integer,integer)'),
  null, 'la search_reports vieja no queda (llamada por nombre ambigua)');
select pg_temp.as(0);
select throws_ok($$select pg_temp.publish(1, 'sighted', '{x}')$$, '42501', null, 'anon no publica');
select throws_ok($$select * from report_matches(gen_random_uuid())$$, '42501', null, 'anon no ve coincidencias');
select throws_ok($$select decide_match(gen_random_uuid(), true)$$, '42501', null, 'anon no decide');
select lives_ok($$select * from search_reports(-17.3938, -66.1570, 5000, seen_since => now() - interval '1 day')$$,
  'anon sí busca con seen_since');

-- publish_report: sesión anónima --------------------------------------------------------------------
select pg_temp.as(3, true);
select set_config('t.first', publish_report(client_ref => pg_temp.ref(1), kind => 'sighted', lat => -17.3901,
  lng => -66.1502, seen_at => now() - interval '1 hour', photo_paths => pg_temp.paths(3, 1, 1), name => 'Visto',
  description => 'En la plaza', size => 'small', colors => '{tan,white}', has_collar => true)::text, true);
select results_eq($$select id::text, client_ref, kind::text, name, description, st_y(location::geometry), st_x(location::geometry), status::text from reports$$,
  $$select current_setting('t.first'), pg_temp.ref(1), 'sighted', 'Visto', 'En la plaza', -17.3901::float8, -66.1502::float8, 'active'$$,
  'sesión anónima publica un avistamiento; lat y lng en su lugar');
select results_eq($$select size::text, sex::text, colors::text, has_collar from report_attributes$$,
  $$values ('small', 'unknown', '{tan,white}', true)$$, 'atributos, con sex por defecto');
select results_eq($$select position::int, process_status::text from report_photos$$, $$values (0, 'pending')$$, 'foto en cola');
select is(publish_report(pg_temp.ref(1), 'sighted', -17.3901, -66.1502, now(), pg_temp.paths(3, 1, 1))::text,
  current_setting('t.first'), 'repetir con el mismo client_ref devuelve el mismo id');
select is(publish_report(pg_temp.ref(1), 'lost', 999, 999, null, null)::text,
  current_setting('t.first'), 'aunque el reintento ya no sea válido (originales borrados al procesar)');
select is((select count(*)::int from reports) * 10 + (select count(*)::int from report_photos), 11, 'sin duplicar aviso ni fotos');
select pg_temp.admin();
select is(pg_temp.quota(3), 1, 'repetir no gasta cupo');
select pg_temp.set_quota(3, 10);
select pg_temp.as(3, true);
select is(pg_temp.publish(1, 'sighted', pg_temp.paths(3, 1, 1))::text, current_setting('t.first'),
  'con el cupo lleno, el reintento sigue devolviendo el id');
select throws_ok($$select pg_temp.publish(2, 'sighted', pg_temp.paths(3, 2, 2))$$, 'KR001', 'too many reports', 'el 11.º de la hora: KR001');
select pg_temp.admin();
select pg_temp.set_quota(3, 9);
select pg_temp.as(3, true);
select lives_ok($$select pg_temp.publish(2, 'sighted', pg_temp.paths(3, 2, 2))$$, 'el 10.º entra');
select throws_ok($$select pg_temp.publish(3, 'lost', pg_temp.paths(3, 3, 3))$$, 'KR002', 'account required', 'sesión anónima: perdido no');
select throws_ok($$select pg_temp.publish(3, 'sheltered', pg_temp.paths(3, 3, 3))$$, 'KR002', 'account required', 'acogido tampoco');
select throws_ok($$select pg_temp.publish(3, 'community', pg_temp.paths(3, 3, 3))$$, 'KR002', 'account required', 'ni comunitario');

-- publish_report: fotos ------------------------------------------------------------------------------
select pg_temp.as(1);
select isnt(pg_temp.publish(1, 'sighted', pg_temp.paths(1, 1, 1))::text, current_setting('t.first'),
  'el client_ref es único por autor, no global');
select lives_ok($$select publish_report(pg_temp.ref(10), 'lost', -17.3938, -66.1570, now(), pg_temp.paths(1, 2, 6),
  verification_question => '¿Marca?')$$, 'cuenta: perdido con pregunta y 5 fotos');
select results_eq($$select position::int, storage_path from (select p.position, o.name as storage_path
    from report_photos p join reports r on r.id = p.report_id
    cross join lateral (select (pg_temp.paths(1, 2, 6))[p.position + 1] as name) o where r.client_ref = pg_temp.ref(10)) x order by 1$$,
  $$select (k - 2)::int, pg_temp.path(1, k) from generate_series(2, 6) k$$, 'posiciones 0 a 4 en el orden enviado');
select throws_ok($$select pg_temp.publish(11, 'sighted', '{}')$$, 'KR003', 'invalid photo', 'sin fotos');
select throws_ok($$select pg_temp.publish(11, 'sighted', null)$$, 'KR003', 'invalid photo', 'fotos null');
select throws_ok($$select pg_temp.publish(11, 'sighted', pg_temp.paths(1, 7, 12))$$, 'KR003', 'invalid photo', '6 fotos');
select throws_ok($$select pg_temp.publish(11, 'sighted', pg_temp.paths(2, 1, 1))$$, 'KR003', 'invalid photo', 'original ajeno');
select throws_ok($$select pg_temp.publish(11, 'sighted', pg_temp.paths(1, 99, 99))$$, 'KR003', 'invalid photo', 'original sin subir');
select throws_ok($$select pg_temp.publish(11, 'sighted', pg_temp.paths(1, 2, 2))$$, 'KR003', 'invalid photo', 'original ya usado en otro aviso');
select throws_ok($$select pg_temp.publish(11, 'sighted', pg_temp.paths(1, 7, 7) || pg_temp.path(1, 7))$$, 'KR003', 'invalid photo', 'repetido en la misma llamada');
select throws_ok($$select pg_temp.publish(11, 'sighted', array[pg_temp.path(1, 7), null])$$, 'KR003', 'invalid photo', 'una foto null');
select pg_temp.admin();
select is((select count(*)::int from reports where client_ref = pg_temp.ref(11)), 0, 'una foto mala no deja aviso a medias');
select is(pg_temp.quota(1), 2, 'ni gasta cupo');

-- publish_report: datos, a cada lado de cada límite ---------------------------------------------------
create function pg_temp.try(ref int, lat float8 default -17.39, lng float8 default -66.15,
  seen timestamptz default now(), name text default null, colors int default 0, kind report_kind default 'sighted',
  question text default null) returns uuid language sql as $$
  select public.publish_report(pg_temp.ref(ref), kind, lat, lng, seen, pg_temp.paths(2, ref - 100, ref - 100),
    name => name, verification_question => question, colors => array_fill('tan'::dog_color, array[colors])) $$;
select pg_temp.as(2);
select lives_ok($$select pg_temp.try(101, lat => 90, lng => 180)$$, 'lat 90 y lng 180 entran');
select lives_ok($$select pg_temp.try(102, lat => -90, lng => -180)$$, 'lat -90 y lng -180 entran');
select throws_ok($$select pg_temp.try(103, lat => 90.0001)$$, 'KR004', 'invalid data', 'lat > 90');
select throws_ok($$select pg_temp.try(103, lat => -90.0001)$$, 'KR004', 'invalid data', 'lat < -90');
select throws_ok($$select pg_temp.try(103, lng => 180.0001)$$, 'KR004', 'invalid data', 'lng > 180');
select throws_ok($$select pg_temp.try(103, lng => -180.0001)$$, 'KR004', 'invalid data', 'lng < -180');
select throws_ok($$select pg_temp.try(103, lat => 'NaN')$$, 'KR004', 'invalid data', 'lat NaN');
select throws_ok($$select pg_temp.try(103, lng => 'Infinity')$$, 'KR004', 'invalid data', 'lng infinito');
select throws_ok($$select pg_temp.try(103, lat => null)$$, 'KR004', 'invalid data', 'sin lat');
select throws_ok($$select pg_temp.try(103, seen => null)$$, 'KR004', 'invalid data', 'sin seen_at');
select throws_ok($$select pg_temp.try(103, kind => null)$$, 'KR004', 'invalid data', 'sin kind');
select throws_ok($$select publish_report(null, 'sighted', -17.39, -66.15, now(), pg_temp.paths(2, 3, 3))$$, 'KR004', 'invalid data', 'sin client_ref');
select lives_ok($$select pg_temp.try(104, name => repeat('a', 60), colors => 8)$$, 'nombre de 60 y 8 colores entran');
select throws_ok($$select pg_temp.try(105, name => repeat('a', 61))$$, 'KR004', 'invalid data', 'nombre de 61');
select throws_ok($$select pg_temp.try(105, colors => 9)$$, 'KR004', 'invalid data', '9 colores');
select throws_ok($$select pg_temp.try(105, question => '¿?')$$, 'KR004', 'invalid data', 'pregunta en un avistamiento');
select throws_ok($$select pg_temp.try(105, seen => '2019-12-31Z')$$, 'KR004', 'invalid data', 'seen_at anterior a 2020');
select lives_ok($$select pg_temp.try(105, seen => now() + interval '1 day')$$, 'un reloj adelantado no impide publicar');
select is((select seen_at from reports where client_ref = pg_temp.ref(105)), now(), 'y seen_at queda en ahora');
select throws_ok($$select publish_report(pg_temp.ref(106), 'sighted', 0, 0, now(), pg_temp.paths(2, 6, 6), colors => '{{tan},{white}}')$$,
  '0A000', null, 'colors anidado: 0A000 (documentado)');
select pg_temp.admin();
delete from auth.users where id = pg_temp.u(40);
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(40), 'role', 'authenticated')::text, true),
  set_config('role', 'authenticated', true);
select throws_ok($$select pg_temp.publish(107, 'sighted', '{x}')$$, '23503', null, 'usuario borrado: 23503 (documentado)');

-- search_reports: seen_since -------------------------------------------------------------------------
select pg_temp.admin();
delete from reports;
create temp table t as select date_bin('15 minutes', now() - interval '2 days', timestamptz '2000-01-01Z') as bin;
grant select on t to anon, authenticated;
insert into reports (id, author_id, kind, location, seen_at)
select pg_temp.r(1), pg_temp.u(1), 'sighted', st_makepoint(-66.1570, -17.3938)::geography, bin + interval '7 minutes' from t;
alter table reports disable trigger reports_before_write;
update reports set public_after = now() - interval '1 day';
alter table reports enable trigger reports_before_write;
create function pg_temp.found(since timestamptz) returns int language sql as $$
  select count(*)::int from public.search_reports(-17.3938, -66.1570, 1000, seen_since => since) $$;
select pg_temp.as(0);
select is(pg_temp.found(null), 1, 'seen_since null: sin filtro');
select is(pg_temp.found((select bin from t)), 1, 'desde el inicio de su tanda: sale');
select is(pg_temp.found((select bin + interval '1 second' from t)), 0, 'un segundo después: no, aunque la hora exacta sea posterior');
select is(pg_temp.found((select bin + interval '7 minutes' from t)), 0, 'con la hora exacta: no (no se puede afinar)');
select is(pg_temp.found('2020-01-01Z'), 1, 'seen_since 2020 entra');
select throws_ok($$select pg_temp.found('2019-12-31 23:59:59Z')$$, '22023', 'invalid seen_since', 'antes de 2020 no');
select lives_ok($$select pg_temp.found(now() + interval '1 day')$$, 'hasta un día en el futuro');
select throws_ok($$select pg_temp.found(now() + interval '1 day 1 second')$$, '22023', 'invalid seen_since', 'más no');
select throws_ok($$select pg_temp.found('-infinity')$$, '22023', 'invalid seen_since', '-infinity no');

-- closed_at, reunido y freno a la reapertura ----------------------------------------------------------
select pg_temp.as(1);
select is((select closed_at from reports), null, 'activo: closed_at null');
update reports set status = 'closed';
select is((select closed_at from reports), now(), 'al cerrar: la pone la base');
select throws_ok($$update reports set closed_at = null$$, '42501', null, 'el autor no la escribe');
select pg_temp.admin();
alter table reports disable trigger reports_before_write;
update reports set closed_at = '2026-01-01Z';
alter table reports enable trigger reports_before_write;
select pg_temp.as(1);
update reports set name = 'x', status = 'closed';
select is((select closed_at from reports), '2026-01-01Z'::timestamptz, 'editar sin cambiar status no la mueve');
update reports set status = 'reunited';
select is((select closed_at from reports), now(), 'de cerrado a reunido: fecha del reencuentro');
select throws_ok($$update reports set status = 'active'$$, 'KR005', 'reunited is final', 'reunido no se reabre');
select throws_ok($$update reports set status = 'closed'$$, 'KR005', 'reunited is final', 'ni pasa a cerrado');
select pg_temp.admin();
insert into reports (id, author_id, kind, status, location, seen_at)
values (pg_temp.r(2), pg_temp.u(2), 'lost', 'closed', st_makepoint(-66.1570, -17.3938)::geography, now());
select is((select closed_at from reports where id = pg_temp.r(2)), now(), 'creado ya cerrado: con fecha');
select throws_ok($$update reports set status = 'active' where id = pg_temp.r(1)$$, 'KR005', null, 'reunido es final también para moderación');
select pg_temp.set_quota(2, 9);
select pg_temp.as(2);
select lives_ok($$update reports set status = 'active'$$, 'reabrir desde cerrado sí (10.º cupo)');
select is((select closed_at from reports), null, 'al reabrir se borra');
update reports set status = 'closed';
select throws_ok($$update reports set status = 'active'$$, 'KR001', 'too many reports', 'abrir y cerrar en bucle: tope de la hora');
select pg_temp.admin();
select lives_ok($$update reports set status = 'active' where id = pg_temp.r(2)$$, 'sin usuario (moderación) no hay tope');

-- Coincidencias --------------------------------------------------------------------------------------
delete from reports;
delete from private.quota;
create function pg_temp.report(n int, author int, kind report_kind) returns void language sql as $$
  insert into reports (id, author_id, kind, location, seen_at)
  values (pg_temp.r(n), pg_temp.u(author), kind, st_makepoint(-66.1570, -17.3938)::geography, now() - interval '3 hours');
  alter table reports disable trigger reports_before_write;
  update reports set public_after = now() - interval '2 hours' where id = pg_temp.r(n);
  alter table reports enable trigger reports_before_write;
  insert into report_photos (report_id, position, storage_path, public_path, embedding, model_version, process_status)
  select pg_temp.r(n), 0, 'm-' || n, 'pub-' || n, ('[1' || repeat(',0', 383) || ']')::vector, 'm1', 'done'
  where kind <> 'lost' $$;
create function pg_temp.match(n int, score real, lost int default 1) returns void language sql as $$
  insert into matches (id, lost_report_id, other_report_id, score)
  values (('f5000000-0000-4000-8000-' || lpad((lost * 1000 + n)::text, 12, '0'))::uuid, pg_temp.r(lost), pg_temp.r(n), score) $$;
create function pg_temp.m(n int, lost int default 1) returns uuid language sql immutable as $$
  select ('f5000000-0000-4000-8000-' || lpad((lost * 1000 + n)::text, 12, '0'))::uuid $$;
create function pg_temp.seen() returns int[] language sql as $$
  select array(select right(id::text, 2)::int from public.report_matches(pg_temp.r(1))) $$;

select pg_temp.report(1, 1, 'lost');
-- 11 y 12 del mismo autor (4); 13 de otro (5); 14 de otro (6), por debajo del umbral.
-- 11 tiene además una segunda foto y una tercera sin procesar (con ruta, que no debe salir).
select pg_temp.report(11, 4, 'sighted');
select pg_temp.report(12, 4, 'sighted');
select pg_temp.report(13, 5, 'sheltered');
select pg_temp.report(14, 6, 'sighted');
select pg_temp.match(11, 0.9);
select pg_temp.match(12, 0.8);
select pg_temp.match(13, 0.65);
select pg_temp.match(14, 0.6499);
insert into report_attributes (report_id, size) values (pg_temp.r(11), 'large');
insert into report_photos (report_id, position, storage_path, public_path, embedding, model_version, process_status)
values (pg_temp.r(11), 1, 'secreto-1', 'pub-11b', ('[1' || repeat(',0', 383) || ']')::vector, 'm1', 'done'),
  (pg_temp.r(11), 2, 'secreto-2', 'pub-11c', null, null, 'pending');

select pg_temp.as(1);
select is(pg_temp.seen(), array[11, 12, 13, 14], 'todos, también dos del mismo autor, ordenados por score');
select results_eq($$select similarity, match_status::text from report_matches(pg_temp.r(1))$$,
  $$values ('high', 'suggested'), ('high', 'suggested'), ('high', 'suggested'), ('medium', 'suggested')$$,
  'high desde 0,65; medium debajo');
select results_eq($$select match_id, id, kind::text, size::text, photo_paths, seen_at, round(distance_m)::int
    from report_matches(pg_temp.r(1)) limit 1$$,
  $$select pg_temp.m(11), pg_temp.r(11), 'sighted', 'large', '{pub-11,pub-11b}'::text[],
    date_bin('15 minutes', now() - interval '3 hours', timestamptz '2000-01-01Z'), 0$$,
  'columnas públicas del otro aviso, con la fecha redondeada');
select is((select count(*)::int from report_matches(pg_temp.r(1)) m, search_reports(-17.3938, -66.1570, 1000) s
  where s.id = m.id and (s.lat, s.lng) = (m.lat, m.lng)), 4, 'la misma ubicación pública que en search_reports');
select pg_temp.as(2);
select is(pg_temp.seen(), '{}', 'un tercero no ve coincidencias');
select pg_temp.as(4);
select is(pg_temp.seen(), '{}', 'ni quien publicó el avistamiento');
select is((select count(*)::int from report_matches(pg_temp.r(11))), 0, 'ni pidiendo por su propio aviso');
select pg_temp.as(3, true);
select is(pg_temp.seen(), '{}', 'ni una sesión anónima ajena');

-- decide_match ----------------------------------------------------------------------------------------
select pg_temp.as(2);
select is(decide_match(pg_temp.m(11), true), false, 'un tercero no decide');
select pg_temp.as(4);
select is(decide_match(pg_temp.m(11), true), false, 'quien publicó el avistamiento tampoco');
select pg_temp.as(1, true);
select is(decide_match(pg_temp.m(11), true), false, 'sin cuenta no se decide');
select pg_temp.as(1);
select is(decide_match(gen_random_uuid(), true), false, 'match inexistente: false');
select is(decide_match(pg_temp.m(11), null), false, 'deshacer algo sin decidir: false');
select is(decide_match(pg_temp.m(11), false), true, '"No es"');
select is(pg_temp.seen(), array[12, 13, 14], 'el rechazado no sale');
select is(decide_match(pg_temp.m(11), true), false, 'solo desde suggested: ya decidido');
select pg_temp.as(4);
select is(decide_match(pg_temp.m(11), null), false, 'otro no puede deshacer');
select pg_temp.as(1);
select is(decide_match(pg_temp.m(11)), true, 'el autor deshace un toque por error');
select pg_temp.admin();
select is((select status::text || coalesce(decided_by::text, '-') || coalesce(decided_at::text, '-') from matches where id = pg_temp.m(11)),
  'suggested--', 'vuelve a suggested sin autor ni fecha');
select pg_temp.as(1);
select is(decide_match(pg_temp.m(12), true), true, '"Es él"');
select is(pg_temp.seen(), array[12, 11, 13, 14], 'el confirmado va primero');
select pg_temp.admin();
select results_eq($$select status::text, decided_by, decided_at from matches where id = pg_temp.m(12)$$,
  $$select 'confirmed', pg_temp.u(1), now()$$, 'guarda quién y cuándo');

-- Fuera lo que ya no es público, del otro lado y del propio
update reports set hidden_at = now() where id = pg_temp.r(13);
update reports set status = 'closed' where id = pg_temp.r(14);
select pg_temp.as(1);
select is(pg_temp.seen(), array[12, 11], 'oculto y cerrado fuera');
select pg_temp.admin();
alter table reports disable trigger reports_before_write;
update reports set public_after = now() where id = pg_temp.r(12);
alter table reports enable trigger reports_before_write;
select pg_temp.as(1);
select is(pg_temp.seen(), array[11], 'el que aún no es público no sale');
-- Confirmar exige que siga visible; rechazar y deshacer, no.
select pg_temp.admin();
update matches set status = 'suggested', decided_by = null, decided_at = null;
update report_photos set process_status = 'rejected' where report_id = pg_temp.r(11);
select pg_temp.as(1);
select is(pg_temp.seen(), '{}', 'sin ninguna foto procesada no sale');
select is(decide_match(pg_temp.m(11), true), false, 'no se confirma: sin foto procesada');
select is(decide_match(pg_temp.m(12), true), false, 'no se confirma: aún no es público');
select is(decide_match(pg_temp.m(13), true), false, 'no se confirma: oculto');
select is(decide_match(pg_temp.m(14), true), false, 'no se confirma: cerrado');
select is(decide_match(pg_temp.m(13), false), true, 'rechazar un oculto sí');
select is(decide_match(pg_temp.m(13)), true, 'y deshacerlo');
select pg_temp.admin();
update report_photos set process_status = 'done' where report_id = pg_temp.r(11) and public_path <> 'pub-11c';
select pg_temp.admin();
update reports set hidden_at = now() where id = pg_temp.r(1);
select pg_temp.as(1);
select is(pg_temp.seen(), '{}', 'perdido oculto: nada');
select is(decide_match(pg_temp.m(11), true), false, 'no se confirma: perdido oculto');
select pg_temp.admin();
update reports set hidden_at = null, status = 'closed' where id = pg_temp.r(1);
select pg_temp.as(1);
select is(pg_temp.seen(), '{}', 'perdido cerrado: nada');
select is(decide_match(pg_temp.m(11), true), false, 'no se confirma: perdido cerrado');
select pg_temp.admin();

-- Tope de 10, y tras un "No es" entra el siguiente
delete from reports;
select pg_temp.report(1, 1, 'lost');
select pg_temp.report(n, n, 'sighted'), pg_temp.match(n, (n / 100.0)::real) from generate_series(10, 30) n;
select pg_temp.as(1);
select is(pg_temp.seen(), array(select generate_series(30, 21, -1)), 'como mucho 10, los mejores');
select is(decide_match(pg_temp.m(30), false), true, '"No es" al primero');
select is(pg_temp.seen(), array(select generate_series(29, 20, -1)), 'aparece el siguiente');

-- Distancia y fecha publicada: las públicas, no las exactas ------------------------------------------
select pg_temp.admin();
delete from reports;
-- Los dos en los bordes de su celda, uno hacia el otro: 3 celdas entre centros, bastante menos entre puntos.
insert into reports (id, author_id, kind, location, seen_at) values
  (pg_temp.r(1), pg_temp.u(1), 'lost', st_makepoint(-66.1575, -17.3925 + 0.0014)::geography, now()),
  (pg_temp.r(2), pg_temp.u(2), 'sighted', st_makepoint(-66.1575, -17.3835 - 0.0014)::geography, now());
create temp table pa as select date_bin('15 minutes', now() - interval '2 hours', timestamptz '2000-01-01Z') as bin;
grant select on pa to authenticated;
alter table reports disable trigger reports_before_write;
update reports set public_after = (select bin from pa) + interval '7 minutes';
alter table reports enable trigger reports_before_write;
insert into report_photos (report_id, position, storage_path, public_path, embedding, model_version, process_status)
values (pg_temp.r(2), 0, 'd-2', 'pub-d2', ('[1' || repeat(',0', 383) || ']')::vector, 'm1', 'done');
select pg_temp.match(2, 0.5);
select ok((select st_distance(a.public_location, b.public_location) - st_distance(a.location, b.location) > 200
  from reports a, reports b where a.id = pg_temp.r(1) and b.id = pg_temp.r(2)), 'los puntos exactos distan bastante menos que las celdas');
select pg_temp.as(1);
select ok((select abs(m.distance_m - s.distance_m) < 10
  from report_matches(pg_temp.r(1)) m, get_report(pg_temp.r(1)) me,
    lateral search_reports(me.lat, me.lng, 5000) s where s.id = m.id), 'distance_m: la de search_reports entre celdas');
select results_eq($$select published_at from report_matches(pg_temp.r(1))$$,
  $$select bin + interval '15 minutes' from pa$$, 'published_at: el cierre de la tanda, no public_after');

-- Flujo real: publicar y procesar. El mismo voluntario ve a Toby dos veces antes de que se publique el perdido.
select pg_temp.admin();
delete from reports;
delete from private.quota;
select pg_temp.as(5, true);
select pg_temp.publish(201, 'sighted', pg_temp.paths(5, 1, 1));
select pg_temp.publish(202, 'sighted', pg_temp.paths(5, 2, 2));
select pg_temp.admin();
create function pg_temp.process() returns void language sql as $$
  alter table reports disable trigger reports_before_write;
  update reports set public_after = now() - interval '1 hour' where public_after > now() - interval '1 hour';
  alter table reports enable trigger reports_before_write;
  select public.complete_photo(p.id, 'flow-' || p.id, null, ('[1' || repeat(',0', 383) || ']')::vector, 'm1')
  from public.report_photos p where p.process_status = 'pending' $$;
select pg_temp.process();
select pg_temp.as(1);
select set_config('t.lost', pg_temp.publish(203, 'lost', pg_temp.paths(1, 20, 20))::text, true);
select pg_temp.admin();
select pg_temp.process();
select pg_temp.as(1);
select is((select client_ref from reports), pg_temp.ref(203), 'el autor lee su client_ref: la app lo usa al borrar');
select pg_temp.as(5, true);
select is((select count(*)::int from reports where client_ref = pg_temp.ref(203)), 0, 'ni otro con sesión lo lee');
select pg_temp.as(1);
select results_eq($$select count(*)::int, count(distinct id)::int from report_matches(current_setting('t.lost')::uuid)$$,
  $$values (2, 2)$$, 'los dos avistamientos del voluntario aparecen');
select is(decide_match((select match_id from report_matches(current_setting('t.lost')::uuid) limit 1), false), true, '"No es" a uno');
select is((select count(*)::int from report_matches(current_setting('t.lost')::uuid)), 1, 'el otro sigue');

-- "Mis avisos" con las políticas actuales, sin función propia ------------------------------------------
select pg_temp.admin();
delete from reports;
select pg_temp.report(1, 1, 'lost');
insert into report_photos (report_id, position, storage_path, public_path, embedding, model_version, process_status, bbox)
values (pg_temp.r(1), 0, 'o-1', 'p-1', ('[1' || repeat(',0', 383) || ']')::vector, 'm1', 'done', '{1,2,3,4}');
insert into contact_requests (report_id, requester_id, message) values (pg_temp.r(1), pg_temp.u(2), 'Hola');
select pg_temp.as(1);
select results_eq($$select position::int, public_path, process_status::text, bbox from report_photos$$,
  $$values (0, 'p-1', 'done', '{1,2,3,4}'::real[])$$, 'el autor lee estado, derivada y bbox de sus fotos');
select throws_ok($$select storage_path from report_photos$$, '42501', null, 'no storage_path');
select throws_ok($$select embedding from report_photos$$, '42501', null, 'no embedding');
select throws_ok($$select model_version from report_photos$$, '42501', null, 'ni model_version');
select throws_ok($$select score from matches$$, '42501', null, 'ni score');
select is((select count(*)::int from contact_requests where status = 'pending'), 1, 've las solicitudes pendientes');
select pg_temp.as(2);
select is((select count(*)::int from report_photos), 0, 'un tercero no lee bbox ni fotos ajenas');
select pg_temp.admin();

select is(private.similarity(1), 'high', 'similarity: 1 es high');
select * from finish();
rollback;
