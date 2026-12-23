begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(83);

-- Helpers (viven en pg_temp: se van con el rollback).
create function pg_temp.mk_user(n int) returns uuid language sql as $$
  insert into auth.users (id, instance_id, aud, role, email)
  values (('b0000000-0000-4000-8000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'test' || n || '@example.com')
  returning id $$;
create function pg_temp.mk_report(author uuid, k report_kind, lat float8 default -17.3938, lon float8 default -66.1570)
returns reports language sql as $$
  insert into reports (author_id, kind, location, seen_at)
  values (author, k, st_setsrid(st_makepoint(lon, lat), 4326)::geography, now())
  returning * $$;
-- Vector de 384 dims: 1 en la posición a, 0,1 en la b.
create function pg_temp.v(a int, b int default 0) returns vector language sql as $$
  select array_agg(case when i = a then 1.0 when i = b then 0.1 else 0.0 end order by i)::vector
  from generate_series(1, 384) i $$;

select pg_temp.mk_user(1);
select pg_temp.mk_user(2);
delete from reports; -- fuera el seed: los máximos y conteos deben ser solo de este test
delete from flags; -- sobreviven al borrado de avisos: fuera las de pruebas manuales

-- RLS y grants: ninguna relación ni función de public es accesible para anon/authenticated
select is((select count(*)::int from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'), 10, '10 tablas en public');
select is((select count(*)::int from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity), 0, 'RLS activada en todas');
create function pg_temp.open_rels(roles text[], pat text) returns int language sql as $$
  select count(*)::int from pg_class c, unnest(roles) r, unnest(array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) p
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'p', 'f', 'S') and c.relname like pat
    and (has_table_privilege(r, c.oid, p) or (p in ('select', 'insert', 'update', 'references') and has_any_column_privilege(r, c.oid, p))) $$;
create function pg_temp.open_fns(roles text[], pat text) returns int language sql as $$
  select count(*)::int from pg_proc f, unnest(roles) r
  where f.pronamespace = 'public'::regnamespace and f.proname like pat and has_function_privilege(r, f.oid, 'execute') $$;
-- La apertura real (CLA-22) se prueba en rls_v1.test.sql; aquí: anon sin tablas y lo nuevo nace cerrado.
select is(pg_temp.open_rels(array['anon'], '%'), 0, 'anon sin acceso a tablas, vistas ni secuencias');
select is(pg_temp.open_fns(array['anon'], '%'), 2, 'anon solo con execute en search_reports y get_report');
select is((select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace), 14, 'hay 14 funciones que comprobar');
-- Default privileges (H): objetos creados después también nacen cerrados.
create table public.zz_probe (id int);
create sequence public.zz_probe_seq;
create function public.zz_probe_fn() returns int language sql as 'select 1';
select is(pg_temp.open_rels(array['anon', 'authenticated'], 'zz\_probe%'), 0, 'tabla y secuencia nuevas nacen cerradas');
select is(pg_temp.open_fns(array['anon', 'authenticated'], 'zz\_probe%'), 0, 'función nueva nace sin execute para PUBLIC/anon/authenticated');
select ok(has_table_privilege('service_role', 'public.reports', 'select, insert, update, delete'), 'service_role con permisos explícitos');

-- Perfil automático
select is((select count(*)::int from profiles where id = 'b0000000-0000-4000-8000-000000000001'), 1, 'perfil creado al crear usuario');

-- public_location
create temp table pts as select * from pg_temp.mk_report('b0000000-0000-4000-8000-000000000001', 'lost', -17.3938, -66.1570);
select is(
  (select public_location::text from pg_temp.mk_report('b0000000-0000-4000-8000-000000000001', 'lost', -17.3935, -66.1575)),
  (select public_location::text from pts), 'dos puntos de la misma celda dan la misma public_location');
select isnt((select public_location::text from pts), (select location::text from pts), 'public_location difiere de location');
insert into reports (author_id, kind, location, seen_at)
-- Puntos fuera de las líneas de la cuadrícula (un punto exacto sobre el borde cae a un lado u otro por redondeo).
select 'b0000000-0000-4000-8000-000000000001', 'lost',
  st_setsrid(st_makepoint(-66.1999987 + 0.08 * ((i * 104729) % 1000) / 1000.0, -17.4299987 + 0.08 * ((i * 7919) % 1000) / 1000.0), 4326)::geography,
  now()
from generate_series(1, 3000) i;
select ok((select max(st_distance(location, public_location)) from reports) < 300, 'public_location a menos de 300 m (3000 puntos)');
select diag('distancia máxima observada (m): ' || (select max(st_distance(location, public_location)) from reports)::text);
select is((select count(*)::int from reports where st_distance(location, public_location) = 0), 0, 'nunca coincide con location');
select throws_ok($$update reports set public_location = location$$, '428C9', null, 'public_location no se puede escribir');
-- Comunitarios: celda de 0,009°
insert into reports (author_id, kind, location, seen_at)
select 'b0000000-0000-4000-8000-000000000001', 'community',
  st_setsrid(st_makepoint(-66.20 + 0.08 * ((i * 104729) % 1000) / 1000.0, -17.43 + 0.08 * ((i * 7919) % 1000) / 1000.0), 4326)::geography, now()
from generate_series(1, 3000) i;
select ok((select max(st_distance(location, public_location)) from reports where kind = 'community') < 700, 'community: public_location a menos de 700 m');
select diag('distancia máxima community (m): ' || (select max(st_distance(location, public_location)) from reports where kind = 'community')::text);
select ok((select max(st_distance(location, public_location)) from reports where kind = 'community') > 300, 'community usa celda más gruesa que el resto');
select is((select count(*)::int from reports where kind = 'community' and st_distance(location, public_location) = 0), 0, 'community: nunca coincide con location');
create temp table cm as select
  (select public_location::text from pg_temp.mk_report('b0000000-0000-4000-8000-000000000001', 'community', -17.3938, -66.1570)) a,
  (select public_location::text from pg_temp.mk_report('b0000000-0000-4000-8000-000000000001', 'community', -17.3915, -66.1520)) b,
  (select public_location::text from pg_temp.mk_report('b0000000-0000-4000-8000-000000000001', 'lost', -17.3938, -66.1570)) c;
select is((select a from cm), (select b from cm), 'community: dos puntos a ~500 m comparten celda');
-- La celda fina cae entera dentro de la gruesa: mismo índice de celda gruesa para centro fino y punto.
select is((select count(*)::int from reports where kind = 'lost'
  and (floor(floor(st_x(location::geometry) / 0.003) / 3) <> floor(floor(st_x(public_location::geometry) / 0.003) / 3)
    or floor(floor(st_y(location::geometry) / 0.003) / 3) <> floor(floor(st_y(public_location::geometry) / 0.003) / 3))), 0,
  'celda fina de 0,003 dentro de la gruesa de 0,009 (3000 puntos)');
select isnt((select a from cm), (select c from cm), 'celda de lost distinta de la de community');
-- Cuadrícula: índices finos -9..9 (negativos y no múltiplos de 3), en el centro de la celda y sobre el borde.
create temp table grid as
select i, off, (select r from pg_temp.mk_report('b0000000-0000-4000-8000-000000000001', 'lost', (i + off) * 0.003, (i + off) * 0.003) r) f,
  (select r from pg_temp.mk_report('b0000000-0000-4000-8000-000000000001', 'community', (i + off) * 0.003, (i + off) * 0.003) r) c
from generate_series(-9, 9) i, (values (0.5), (0.0)) o (off);
select is((select count(*)::int from grid where off = 0.5
  and (abs(st_x((c).public_location::geometry) - (floor(i / 3.0) + 0.5) * 0.009) > 1e-9
    or abs(st_y((c).public_location::geometry) - (floor(i / 3.0) + 0.5) * 0.009) > 1e-9
    or abs(st_x((f).public_location::geometry) - (i + 0.5) * 0.003) > 1e-9)), 0, 'cuadrícula: centros esperados con índices negativos y no múltiplos de 3');
select is((select count(*)::int from grid where
  abs(st_x((c).public_location::geometry) - st_x((f).public_location::geometry)) > 0.003 + 1e-9
  or abs(st_y((c).public_location::geometry) - st_y((f).public_location::geometry)) > 0.003 + 1e-9), 0, 'cuadrícula: la celda fina cae dentro de la gruesa, también sobre los bordes');
select is((select count(*)::int from grid where off = 0 and st_x((f).public_location::geometry) = st_x((f).location::geometry)), 0, 'cuadrícula: el centro nunca coincide con el punto sobre un borde');
drop table grid;
select ok(not exists (select 1 from pg_indexes where schemaname = 'public' and indexdef ilike '%(location)%'), 'D: sin índice sobre location');
select ok(col_description('public.reports'::regclass, (select attnum from pg_attribute where attrelid = 'public.reports'::regclass and attname = 'location')) like '%public_location%', 'D: comentario de columna con la regla');
-- created_at / public_after los pone la base
delete from reports;
create temp table r as select
  (select r from pg_temp.mk_report('b0000000-0000-4000-8000-000000000001', 'lost') r) l;
insert into reports (author_id, kind, location, seen_at, created_at, public_after) values
  ('b0000000-0000-4000-8000-000000000001', 'lost', st_makepoint(-66.157, -17.39)::geography, now(), '2020-01-01', '2030-01-01'),
  ('b0000000-0000-4000-8000-000000000001', 'sighted', st_makepoint(-66.157, -17.39)::geography, now(), '2020-01-01', '2030-01-01'),
  ('b0000000-0000-4000-8000-000000000001', 'sheltered', st_makepoint(-66.157, -17.39)::geography, now(), '2020-01-01', '2030-01-01'),
  ('b0000000-0000-4000-8000-000000000001', 'community', st_makepoint(-66.157, -17.39)::geography, now(), '2020-01-01', '2030-01-01');
select is((select count(*)::int from reports where created_at = now()), 5, 'created_at del cliente ignorado');
select is((select public_after - created_at from reports where kind = 'lost' limit 1), interval '0', 'lost: sin retraso');
select is((select public_after - created_at from reports where kind = 'sheltered'), interval '0', 'sheltered: sin retraso');
select is((select public_after - created_at from reports where kind = 'sighted'), interval '30 minutes', 'sighted: 30 min');
select is((select public_after - created_at from reports where kind = 'community'), interval '30 minutes', 'community: 30 min');
select col_default_is('reports', 'public_after', 'now()', 'public_after con default now()');

-- B: location, kind, created_at y public_after inmutables
select throws_ok($$update reports set public_after = '2030-01-01' where kind = 'sheltered'$$, 'P0001', 'reports.public_after is immutable', 'public_after inmutable');
select throws_ok($$update reports set kind = 'sighted' where kind = 'sheltered'$$, 'P0001', 'reports.kind is immutable', 'kind inmutable');
select throws_ok($$update reports set location = st_makepoint(-66.1571, -17.39)::geography where kind = 'lost' and created_at = now()$$, 'P0001', 'reports.location is immutable', 'location inmutable');
select throws_ok($$update reports set created_at = now() - interval '1 day'$$, 'P0001', 'reports.created_at is immutable', 'created_at inmutable');
select lives_ok($$update reports set name = 'Rex', location = location where kind = 'sheltered'$$, 'update sin tocar location ni kind permitido');

-- I: author_id ya no lo controla el trigger
select lives_ok($$update reports set author_id = 'b0000000-0000-4000-8000-000000000002' where kind = 'sheltered'$$, 'I: author_id modificable (se controla con permisos)');
update reports set author_id = 'b0000000-0000-4000-8000-000000000001' where kind = 'sheltered';

-- J: seen_at futuro se recorta a now()
select lives_ok($$insert into reports (author_id, kind, location, seen_at) values
  ('b0000000-0000-4000-8000-000000000001', 'lost', st_makepoint(-66.157, -17.39)::geography, now() + interval '2 days')$$, 'J: seen_at futuro aceptado');
select is((select max(seen_at) from reports), now(), 'J: seen_at futuro queda en now()');
select is((select seen_at from reports where kind = 'sighted'), now(), 'seen_at pasado o actual intacto');
update reports set seen_at = now() + interval '1 hour' where kind = 'sighted';
select is((select seen_at from reports where kind = 'sighted'), now(), 'J: update con seen_at futuro se recorta');

-- A: hidden fuera de status, hidden_at en reports
select enum_has_labels('report_status', array['active', 'reunited', 'closed'], 'A: report_status sin hidden');
select col_is_null('reports', 'hidden_at', 'A: hidden_at nullable');
select ok((select indexdef from pg_indexes where indexname = 'reports_feed_idx') like '%status = ''active''%hidden_at IS NULL%', 'A: índice del feed filtra status activo y hidden_at nulo');
select throws_ok($$update reports set status = 'hidden'$$, '22P02', null, 'A: status hidden inválido');

-- K: location vacía
select throws_ok($$insert into reports (author_id, kind, location, seen_at) values
  ('b0000000-0000-4000-8000-000000000001', 'lost', 'POINT EMPTY'::geography, now())$$, '23514', null, 'K: location vacía rechazada');

-- E: una zona por persona
select col_is_pk('zone_subscriptions', 'user_id', 'E: user_id es la PK de zone_subscriptions');
insert into zone_subscriptions (user_id, center) values ('b0000000-0000-4000-8000-000000000002', st_makepoint(-66.157, -17.39)::geography);
select throws_ok($$insert into zone_subscriptions (user_id, center) values ('b0000000-0000-4000-8000-000000000002', st_makepoint(-66.1, -17.4)::geography)$$, '23505', null, 'E: segunda zona rechazada');

-- Fotos
create temp table rid as select (l).id from r;
select throws_ok(format($$insert into report_photos (report_id, storage_path, position, embedding) values (%L, 'x1', 0, pg_temp.v(1))$$, (select id from rid)),
  '23514', null, 'embedding sin model_version rechazado');
select throws_ok(format($$insert into report_photos (report_id, storage_path, position, model_version) values (%L, 'x2', 0, 'dinov2-s')$$, (select id from rid)),
  '23514', null, 'model_version sin embedding rechazado');
select throws_ok(format($$insert into report_photos (report_id, storage_path, position, process_status) values (%L, 'x3', 0, 'done')$$, (select id from rid)),
  '23514', null, 'done sin embedding rechazado');
select throws_ok(format($$insert into report_photos (report_id, storage_path, position, embedding, model_version, process_status) values (%L, 'x3b', 0, pg_temp.v(1), 'dinov2-s', 'done')$$, (select id from rid)),
  '23514', null, 'K: done sin public_path rechazado');
select col_not_null('report_photos', 'next_attempt_at', 'K: next_attempt_at not null');
select col_default_is('report_photos', 'next_attempt_at', 'now()', 'K: next_attempt_at default now()');
select ok((select indexdef from pg_indexes where indexname = 'report_photos_retry_idx') like '%(next_attempt_at)%', 'K: índice de reintentos por next_attempt_at');
select throws_ok(format($$insert into report_photos (report_id, storage_path, position, bbox) values (%L, 'x4', 0, '{0,0,1}')$$, (select id from rid)),
  '23514', null, 'bbox de 3 valores rechazado');

-- kNN
insert into report_photos (report_id, storage_path, position, public_path, embedding, model_version, process_status) values
  ((select id from rid), 'knn-a', 0, 'pub-a', pg_temp.v(1), 'dinov2-s', 'done'),
  ((select id from rid), 'knn-b', 1, 'pub-b', pg_temp.v(2), 'dinov2-s', 'done'),
  ((select id from rid), 'knn-c', 2, 'pub-c', pg_temp.v(3), 'dinov2-s', 'done');
select is((select storage_path from report_photos where embedding is not null order by embedding <=> pg_temp.v(1, 2) limit 1), 'knn-a', 'kNN: vecino más cercano');
select is((select array_agg(storage_path order by embedding <=> pg_temp.v(1, 2)) from report_photos where embedding is not null),
  array['knn-a', 'knn-b', 'knn-c'], 'kNN: orden por distancia coseno');

-- G: cola al cambiar rutas
select is((select count(*)::int from storage_deletions), 0, 'G: aún sin cola');
update report_photos set quality = 0.5 where storage_path = 'knn-a';
select is((select count(*)::int from storage_deletions), 0, 'G: update ajeno no encola nada');
update report_photos set public_path = 'pub-a2' where storage_path = 'knn-a';
select results_eq($$select storage_path, public_path from storage_deletions$$, $$values (null::text, 'pub-a'::text)$$, 'G: public_path reemplazado encola solo el viejo');
insert into report_photos (report_id, storage_path, position) values ((select id from rid), 'np', 3);
update report_photos set public_path = 'np-pub' where storage_path = 'np';
select is((select count(*)::int from storage_deletions), 1, 'G: public_path nuevo desde null no encola');
delete from report_photos where storage_path = 'np';
select is((select count(*)::int from storage_deletions where storage_path = 'np' and public_path = 'np-pub'), 1, 'G: borrar encola las rutas actuales');
delete from storage_deletions;

-- Contactos duplicados
insert into contact_requests (report_id, requester_id, message) values ((select id from rid), 'b0000000-0000-4000-8000-000000000002', 'Hola');
select throws_ok(format($$insert into contact_requests (report_id, requester_id, message) values (%L, 'b0000000-0000-4000-8000-000000000002', 'Otra vez')$$, (select id from rid)),
  '23505', null, 'segundo pedido de contacto rechazado');
select throws_ok(format($$insert into contact_requests (report_id, requester_id, message) values (%L, 'b0000000-0000-4000-8000-000000000001', '')$$, (select id from rid)),
  '23514', null, 'mensaje vacío rechazado');

-- F: flags con copia del contenido
insert into reports (author_id, kind, name, description, location, seen_at)
values ('b0000000-0000-4000-8000-000000000001', 'lost', 'Fido', 'Descripción original', st_makepoint(-66.157, -17.39)::geography, now());
update profiles set whatsapp = '+59100000009' where id = 'b0000000-0000-4000-8000-000000000001';
create temp table fid as select id from reports where name = 'Fido';
-- La denuncia exige aviso visible: se atrasa public_after (solo el dueño de la tabla puede, sin trigger).
alter table reports disable trigger reports_before_write;
update reports set public_after = now() - interval '1 hour' where id = (select id from fid);
alter table reports enable trigger reports_before_write;
insert into flags (target_type, target_id, reporter_id, reason, target_author_id, target_snapshot)
select 'report', id, 'b0000000-0000-4000-8000-000000000002', 'estafa', '00000000-0000-0000-0000-000000000000', '{"falso": true}' from fid;
select is((select target_author_id from flags where target_type = 'report'), 'b0000000-0000-4000-8000-000000000001'::uuid, 'F: target_author_id sale de la fila real');
select is((select target_snapshot from flags where target_type = 'report'), '{"name": "Fido", "description": "Descripción original", "kind": "lost", "verification_question": null, "breed_guess": null, "photos": []}'::jsonb, 'F: snapshot del aviso ignora lo que manda el cliente');
select ok((select target_snapshot::text from flags where target_type = 'report') !~* 'location|whatsapp|\+591|POINT', 'F: snapshot sin ubicación exacta ni WhatsApp');
insert into flags (target_type, target_id, reporter_id, reason)
select 'contact_request', id, 'b0000000-0000-4000-8000-000000000001', 'acoso' from contact_requests;
select is((select target_snapshot from flags where target_type = 'contact_request'),
  (select jsonb_build_object('message', message, 'answer', answer, 'report_id', report_id) from contact_requests), 'F: snapshot del pedido de contacto');
select is((select target_author_id from flags where target_type = 'contact_request'), 'b0000000-0000-4000-8000-000000000002'::uuid, 'F: target_author_id del pedido = solicitante');
select throws_ok($$insert into flags (target_type, target_id, reporter_id, reason) values ('report', gen_random_uuid(), 'b0000000-0000-4000-8000-000000000001', 'x')$$, 'P0001', 'flag not allowed', 'F: objetivo inexistente rechazado');
select throws_ok(format($$insert into flags (target_type, target_id, reporter_id, reason) values ('report', %L, 'b0000000-0000-4000-8000-000000000002', 'otra vez')$$, (select id from fid)), '23505', null, 'F: una denuncia por persona y objetivo');
select col_is_null('flags', 'reporter_id', 'F: reporter_id nullable');

-- G + cascada: borrar la cuenta del autor
delete from auth.users where id = 'b0000000-0000-4000-8000-000000000001';
select is((select count(*)::int from profiles where id = 'b0000000-0000-4000-8000-000000000001'), 0, 'cascada: perfil');
select is((select count(*)::int from reports where author_id = 'b0000000-0000-4000-8000-000000000001'), 0, 'cascada: avisos');
select is((select count(*)::int from report_photos) + (select count(*)::int from contact_requests), 0, 'cascada: fotos y solicitudes');
select is((select count(*)::int from storage_deletions), 3, 'G: cada foto borrada en cascada queda en storage_deletions');
select is((select array_agg(public_path order by public_path) from storage_deletions), array['pub-a2', 'pub-b', 'pub-c'], 'G: guarda public_path');
select is((select count(*)::int from storage_deletions where storage_path in ('knn-a', 'knn-b', 'knn-c')), 3, 'G: guarda storage_path');
select is((select count(*)::int from flags), 2, 'F: las denuncias sobreviven al borrado de cuentas y avisos');
select is((select count(*)::int from flags where reporter_id is null), 1, 'F: reporter_id queda en null al borrar al denunciante');
select is((select target_snapshot->>'name' from flags where target_type = 'report'), 'Fido', 'F: el snapshot sobrevive al borrado del aviso');
select is((select target_author_id from flags where target_type = 'report'), 'b0000000-0000-4000-8000-000000000001'::uuid, 'F: target_author_id sobrevive');

select * from finish();
rollback;
