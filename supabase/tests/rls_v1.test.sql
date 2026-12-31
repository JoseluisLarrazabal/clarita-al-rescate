-- RLS v1 (CLA-22). Simula roles con set local role + request.jwt.claims. Plan: docs/plan-rls-v1.md.
-- Fixtures como postgres; las comprobaciones, como anon/authenticated. Todo se deshace con el rollback.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(153);

create function pg_temp.mk_user(n int, anon boolean default false) returns void language sql as $$
  insert into auth.users (id, instance_id, aud, role, email, is_anonymous)
  values (('b1000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'rls' || n || '@example.com', anon) $$;
create function pg_temp.mkr(n int, author text, k report_kind, lat float8, lon float8, q text default null) returns void language sql as $$
  insert into reports (id, author_id, kind, name, verification_question, location, seen_at)
  values (('c2000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, author::uuid, k, 'Aviso ' || n, q,
    st_setsrid(st_makepoint(lon, lat), 4326)::geography, now() - interval '2 hours 7 minutes 33 seconds') $$;

select pg_temp.mk_user(1); select pg_temp.mk_user(2); select pg_temp.mk_user(3, true); select pg_temp.mk_user(4); select pg_temp.mk_user(5);
delete from reports; -- fuera el seed
delete from flags; -- sobreviven al borrado de avisos: fuera las de pruebas manuales
update profiles set whatsapp = '+59100000011' where id = 'b1000000-0000-4000-8000-000000000001'; -- A con WhatsApp; D no

-- Avisos: lat/lon alrededor de -17.3938, -66.1570 (R1 y R7 en la misma celda, distinto punto exacto).
select pg_temp.mkr(1, 'b1000000-0000-4000-8000-000000000001', 'lost', -17.3938, -66.1570, '¿Qué señas tiene?');
select pg_temp.mkr(2, 'b1000000-0000-4000-8000-000000000001', 'sheltered', -17.4038, -66.1570);
select pg_temp.mkr(3, 'b1000000-0000-4000-8000-000000000001', 'sighted', -17.4138, -66.1570);
select pg_temp.mkr(4, 'b1000000-0000-4000-8000-000000000001', 'lost', -17.3938, -66.1570); -- oculto
select pg_temp.mkr(5, 'b1000000-0000-4000-8000-000000000001', 'lost', -17.3938, -66.1570); -- cerrado
select pg_temp.mkr(6, 'b1000000-0000-4000-8000-000000000001', 'lost', -17.3938, -66.1570); -- recién creado: aún no publicado
select pg_temp.mkr(7, 'b1000000-0000-4000-8000-000000000002', 'lost', -17.3935, -66.1575);
select pg_temp.mkr(8, 'b1000000-0000-4000-8000-000000000004', 'lost', -17.4238, -66.1570);
select pg_temp.mkr(9, 'b1000000-0000-4000-8000-000000000001', 'lost', -17.4318, -66.1570);  -- tanda anterior: visible
select pg_temp.mkr(10, 'b1000000-0000-4000-8000-000000000001', 'lost', -17.4318, -66.1570); -- tanda en curso: oculto aunque public_after <= now()
alter table reports disable trigger reports_before_write;
update reports set public_after = now() - interval '2 hours' where id not in ('c2000000-0000-4000-8000-000000000006', 'c2000000-0000-4000-8000-000000000009', 'c2000000-0000-4000-8000-000000000010');
update reports set public_after = private.bin15(now()) - interval '1 second' where id = 'c2000000-0000-4000-8000-000000000009';
update reports set public_after = private.bin15(now()) where id = 'c2000000-0000-4000-8000-000000000010';
alter table reports enable trigger reports_before_write;
update reports set hidden_at = now() where id = 'c2000000-0000-4000-8000-000000000004';
update reports set status = 'closed' where id = 'c2000000-0000-4000-8000-000000000005';
insert into report_attributes (report_id, size, sex, colors, has_collar, breed_guess)
values ('c2000000-0000-4000-8000-000000000001', 'medium', 'male', '{brown,white}', true, 'mestizo');

-- Inventario ---------------------------------------------------------------------------------------
select is((select count(*)::int from pg_class where relnamespace = 'public'::regnamespace and relkind in ('v', 'm', 'f')), 0, 'sin vistas en public');
select is((select count(*)::int from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity), 0, 'toda tabla de public con RLS');
select is((select count(*)::int from pg_class c where relnamespace = 'public'::regnamespace and relkind in ('r', 'S')
  and (has_table_privilege('anon', c.oid, 'select, insert, update, delete') or has_any_column_privilege('anon', c.oid, 'select, insert, update'))), 0, 'anon sin acceso a ninguna tabla');
select is((select array_agg(proname::text order by proname) from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege('anon', oid, 'execute')),
  array['get_report', 'search_reports'], 'anon ejecuta solo search_reports y get_report');
select is((select array_agg(proname::text order by proname) from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege('authenticated', oid, 'execute')),
  array['contact_whatsapp', 'decide_match', 'delete_account', 'get_report', 'publish_report', 'report_matches', 'respond_contact_request', 'search_reports'], 'authenticated ejecuta solo las 8 funciones públicas');
select is((select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace and prosecdef and not (coalesce(proconfig, '{}') @> array['search_path=""'])), 0, 'toda función security definer con search_path vacío');
select ok(not has_schema_privilege('anon', 'private', 'usage') and has_schema_privilege('authenticated', 'private', 'usage'), 'private: sin USAGE para anon, con USAGE para authenticated (políticas)');
select is((select count(*)::int from pg_proc where pronamespace = 'private'::regnamespace and has_function_privilege('anon', oid, 'execute')), 0, 'private: nada ejecutable por anon ni PUBLIC');
select is((select count(*)::int from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename in ('reports', 'contact_requests', 'profiles')), 0, 'reports fuera de la publicación supabase_realtime');

-- Privilegios por columna ----------------------------------------------------------------------------
select is((select count(*)::int from (values ('report_photos', 'storage_path'), ('report_photos', 'embedding'), ('matches', 'score'),
    ('report_photos', 'quality'), ('storage_deletions', 'storage_path')) v (t, c)
  cross join unnest(array['anon', 'authenticated']) r
  where has_column_privilege(r, 'public.' || t, c, 'select') or has_column_privilege(r, 'public.' || t, c, 'update')
    or (t || c <> 'report_photosstorage_path' and has_column_privilege(r, 'public.' || t, c, 'insert'))), 0,
  'storage_path, embedding y score: nadie los lee ni cambia');
select is((select count(*)::int from (values ('reports', 'location'), ('reports', 'author_id'), ('profiles', 'whatsapp'), ('reports', 'public_location')) v (t, c)
  where has_column_privilege('anon', 'public.' || t, c, 'select')), 0, 'anon no lee location, author_id, whatsapp ni public_location');
select is((select count(*)::int from (values ('reports', 'id'), ('reports', 'author_id'), ('reports', 'status'), ('reports', 'hidden_at'), ('reports', 'created_at'), ('reports', 'public_after'), ('reports', 'closed_at'),
    ('contact_requests', 'id'), ('contact_requests', 'requester_id'), ('contact_requests', 'status'), ('contact_requests', 'decided_at'), ('contact_requests', 'created_at'),
    ('flags', 'id'), ('flags', 'reporter_id'), ('flags', 'target_author_id'), ('flags', 'target_snapshot'), ('flags', 'created_at'),
    ('report_attributes', 'colors') ) v (t, c)
  where t <> 'report_attributes' and has_column_privilege('authenticated', 'public.' || t, c, 'insert')), 0, 'INSERT: sin grant en id, status, autoría, fechas ni snapshot');
select is((select count(*)::int from (values ('location'), ('kind'), ('seen_at'), ('public_after'), ('created_at'), ('hidden_at'), ('deleted_at'), ('hidden_reason'), ('restored_at'), ('author_id'), ('id'), ('public_location'), ('closed_at'), ('client_ref')) v (c)
  where has_column_privilege('authenticated', 'public.reports', c, 'update')), 0, 'UPDATE de reports: sin grant en location, kind, seen_at, fechas, hidden_at ni author_id');
select ok(has_column_privilege('authenticated', 'public.reports', 'name', 'insert') and not has_table_privilege('authenticated', 'public.reports', 'insert'), 'INSERT de reports solo por lista de columnas');
select is((select count(*)::int from (values ('matches'), ('zone_subscriptions'), ('devices'), ('storage_deletions')) v (t)
  where has_any_column_privilege('authenticated', 'public.' || t, 'select, insert, update') or has_table_privilege('authenticated', 'public.' || t, 'delete')), 0, 'tablas cerradas siguen cerradas');
select is((select count(*)::int from pg_proc p, unnest(p.proargnames, p.proargmodes) a (n, m)
  where p.pronamespace = 'public'::regnamespace and p.proname in ('search_reports', 'get_report', 'report_matches') and a.m = 't'
    and a.n in ('location', 'public_location', 'author_id', 'created_at', 'public_after', 'hidden_at', 'whatsapp', 'status', 'score', 'decided_at', 'storage_path', 'embedding', 'closed_at')), 0, 'la salida pública no tiene columnas privadas');

-- is_account ------------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "b1000000-0000-4000-8000-000000000001", "role": "authenticated", "is_anonymous": false}';
select is(private.is_account(), true, 'is_account: is_anonymous false = cuenta');
set local request.jwt.claims = '{"sub": "b1000000-0000-4000-8000-000000000001", "role": "authenticated", "is_anonymous": true}';
select is(private.is_account(), false, 'is_account: is_anonymous true = no cuenta');
set local request.jwt.claims = '{"sub": "b1000000-0000-4000-8000-000000000001", "role": "authenticated"}';
select is(private.is_account(), false, 'is_account: sin claim = no cuenta');
reset role;

-- Salida pública (anon) ----------------------------------------------------------------------------
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select is((select array_agg(id) from search_reports(-17.3938, -66.1570, 5000)),
  array['c2000000-0000-4000-8000-000000000001', 'c2000000-0000-4000-8000-000000000007', 'c2000000-0000-4000-8000-000000000002', 'c2000000-0000-4000-8000-000000000003', 'c2000000-0000-4000-8000-000000000008', 'c2000000-0000-4000-8000-000000000009']::uuid[],
  'search_reports: solo visibles (sin oculto, cerrado, no publicado ni tanda en curso), por distancia pública y después id');
select is((select count(*)::int from search_reports(-17.3938, -66.1570, 500)), 2, 'search_reports: el radio filtra por public_location');
select is((select array_agg(id) from search_reports(-17.3938, -66.1570, 5000, '{sheltered}')), array['c2000000-0000-4000-8000-000000000002']::uuid[], 'search_reports: filtro por kind');
select is((select array_agg(id) from search_reports(-17.3938, -66.1570, 5000, null, 2, 1)), array['c2000000-0000-4000-8000-000000000007', 'c2000000-0000-4000-8000-000000000002']::uuid[], 'search_reports: max y skip');
select is((select count(distinct (lat, lng, distance_m))::int from search_reports(-17.3938, -66.1570, 5000) where id in ('c2000000-0000-4000-8000-000000000001', 'c2000000-0000-4000-8000-000000000007')), 1,
  'un punto exacto distinto en la misma celda no cambia lat, lng ni distancia');
select is((select (round(lat::numeric, 4), round(lng::numeric, 4)) from get_report('c2000000-0000-4000-8000-000000000001')), (-17.3925, -66.1575), 'get_report: lat y lng son el centro de la celda, no el punto exacto');
select is((select count(*)::int from get_report('c2000000-0000-4000-8000-000000000004')) + (select count(*)::int from get_report('c2000000-0000-4000-8000-000000000005')) + (select count(*)::int from get_report('c2000000-0000-4000-8000-000000000006')) + (select count(*)::int from get_report('c2000000-0000-4000-8000-000000000010')), 0,
  'get_report: no devuelve ocultos, cerrados ni no publicados');
select is((select size::text || sex::text from get_report('c2000000-0000-4000-8000-000000000001')), 'mediummale', 'get_report: atributos');
select is((select count(*)::int from get_report('c2000000-0000-4000-8000-000000000002') where size is null), 1, 'get_report: aviso sin atributos sale con left join');
select ok((select extract(minute from seen_at)::int % 15 = 0 and extract(second from seen_at) = 0 and extract(minute from published_at)::int % 15 = 0 and extract(second from published_at) = 0 from get_report('c2000000-0000-4000-8000-000000000001')),
  'seen_at y published_at redondeados a 15 min');
select is((select published_at from get_report('c2000000-0000-4000-8000-000000000001')), date_bin('15 minutes', now() - interval '2 hours', timestamptz '2000-01-01 00:00:00+00') + interval '15 minutes', 'published_at = fin de la tanda de public_after');
select is((select published_at from get_report('c2000000-0000-4000-8000-000000000009')), date_bin('15 minutes', now(), timestamptz '2000-01-01 00:00:00+00'), 'published_at de la tanda anterior = inicio de la tanda en curso');
select is((select verification_question from get_report('c2000000-0000-4000-8000-000000000001')), '¿Qué señas tiene?', 'la pregunta de verificación es pública');
select throws_ok($$select * from search_reports(91, 0, 1000)$$, '22023', 'invalid center_lat', 'lat fuera de rango');
select throws_ok($$select * from search_reports(0, -181, 1000)$$, '22023', 'invalid center_lng', 'lng fuera de rango');
select throws_ok($$select * from search_reports(0, 0, 499)$$, '22023', 'invalid radius_m', 'radio menor a 500');
select throws_ok($$select * from search_reports(0, 0, 20001)$$, '22023', 'invalid radius_m', 'radio mayor a 20000');
select throws_ok($$select * from search_reports(0, 0, 1000, null, 101)$$, '22023', 'invalid max', 'max mayor a 100');
select throws_ok($$select * from search_reports(0, 0, 1000, null, 0)$$, '22023', 'invalid max', 'max menor a 1');
select throws_ok($$select * from search_reports(0, 0, 1000, null, 10, -1)$$, '22023', 'invalid skip', 'skip negativo');
select throws_ok($$select * from search_reports(0, 0, 1000, null, 10, 1001)$$, '22023', 'invalid skip', 'skip mayor a 1000');
select throws_ok($$select * from search_reports(null, 0, 1000)$$, '22023', 'invalid center_lat', 'lat nula');
select throws_ok($$select * from search_reports(0, 0, 1000, array_fill('lost'::report_kind, array[5]))$$, '22023', 'invalid kinds', 'kinds: máximo 4');
select throws_ok($$select count(*) from reports$$, '42501', null, 'anon no lee reports');
select throws_ok($$select count(*) from profiles$$, '42501', null, 'anon no lee profiles');
select throws_ok($$select count(*) from contact_requests$$, '42501', null, 'anon no lee contact_requests');
select throws_ok($$select count(*) from flags$$, '42501', null, 'anon no lee flags');
select throws_ok($$select respond_contact_request(gen_random_uuid(), true)$$, '42501', null, 'anon no ejecuta respond_contact_request');
select throws_ok($$select contact_whatsapp(gen_random_uuid())$$, '42501', null, 'anon no ejecuta contact_whatsapp');
reset role;

-- Sesión anónima ---------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "b1000000-0000-4000-8000-000000000003", "role": "authenticated", "is_anonymous": true}';
select lives_ok($$insert into reports (kind, name, location, seen_at) values ('sighted', 'Visto', st_makepoint(-66.157, -17.39)::geography, now())$$, 'anónima: avistamiento sí');
select is((select count(*)::int from reports where author_id = 'b1000000-0000-4000-8000-000000000003'), 1, 'anónima: author_id sale del token (default)');
select is((select count(*)::int from reports), 1, 'anónima: solo lee sus avisos');
select throws_ok($$insert into reports (kind, location, seen_at) values ('lost', st_makepoint(-66.157, -17.39)::geography, now())$$, '42501', null, 'anónima: perdido no');
select throws_ok($$insert into reports (kind, location, seen_at) values ('sheltered', st_makepoint(-66.157, -17.39)::geography, now())$$, '42501', null, 'anónima: refugio no');
select throws_ok($$insert into reports (kind, location, seen_at) values ('community', st_makepoint(-66.157, -17.39)::geography, now())$$, '42501', null, 'anónima: comunitario no');
select throws_ok($$insert into reports (kind, verification_question, location, seen_at) values ('sighted', '¿?', st_makepoint(-66.157, -17.39)::geography, now())$$, '23514', null, 'pregunta de verificación solo en lost y sheltered');
select throws_ok($$insert into contact_requests (report_id, message, answer) values ('c2000000-0000-4000-8000-000000000001', 'Hola', 'x')$$, '42501', null, 'anónima: no pide contacto');
select throws_ok($$insert into flags (target_type, target_id, reason) values ('report', 'c2000000-0000-4000-8000-000000000001', 'x')$$, '42501', null, 'anónima: no denuncia');
select throws_ok($$update profiles set whatsapp = '+59100000099' where id = 'b1000000-0000-4000-8000-000000000003'$$, '42501', null, 'anónima: no guarda WhatsApp');
select lives_ok($$update profiles set display_name = 'Anónimo' where id = 'b1000000-0000-4000-8000-000000000003'$$, 'anónima: sí puede poner nombre');
select is(contact_whatsapp(gen_random_uuid()), null, 'anónima: contact_whatsapp devuelve null');
select is(respond_contact_request(gen_random_uuid(), true), false, 'anónima: respond_contact_request no hace nada');
reset role;

-- Cuenta B: avisos propios y ajenos ------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "b1000000-0000-4000-8000-000000000002", "role": "authenticated", "is_anonymous": false}';
select lives_ok($$insert into reports (kind, name, verification_question, location, seen_at) values ('lost', 'Mío', '¿Marca?', st_makepoint(-66.157, -17.39)::geography, now())$$, 'cuenta: perdido con pregunta');
select is((select count(*)::int from reports where author_id = 'b1000000-0000-4000-8000-000000000002'), 2, 'cuenta: author_id = token');
select is((select count(*)::int from reports where author_id = 'b1000000-0000-4000-8000-000000000001'), 0, 'cuenta: no lee avisos ajenos');
select is((select count(*)::int from reports where id = 'c2000000-0000-4000-8000-000000000001'), 0, 'cuenta: no lee location de un aviso ajeno (0 filas)');
select throws_ok($$insert into reports (author_id, kind, location, seen_at) values ('b1000000-0000-4000-8000-000000000001', 'lost', st_makepoint(-66.157, -17.39)::geography, now())$$, '42501', null, 'cuenta: no elige author_id');
select throws_ok($$insert into reports (id, kind, location, seen_at) values ('c2000000-0000-4000-8000-000000000001', 'lost', st_makepoint(-66.157, -17.39)::geography, now())$$, '42501', null, 'cuenta: no envía id (sin oráculo de ocultos)');
select throws_ok($$insert into reports (kind, status, location, seen_at) values ('lost', 'closed', st_makepoint(-66.157, -17.39)::geography, now())$$, '42501', null, 'cuenta: no envía status');
select is_empty($$update reports set name = 'Hack' where id = 'c2000000-0000-4000-8000-000000000001' returning 1$$, 'cuenta: no edita avisos ajenos');
select is_empty($$delete from reports where id = 'c2000000-0000-4000-8000-000000000001' returning 1$$, 'cuenta: no borra avisos ajenos');
select lives_ok($$update reports set name = 'Mío 2', status = 'closed' where id = 'c2000000-0000-4000-8000-000000000007'$$, 'cuenta: edita nombre y status propios');
select throws_ok($$update reports set author_id = 'b1000000-0000-4000-8000-000000000001' where id = 'c2000000-0000-4000-8000-000000000007'$$, '42501', null, 'cuenta: no cambia author_id');
select throws_ok($$update reports set location = st_makepoint(-66.1, -17.3)::geography where id = 'c2000000-0000-4000-8000-000000000007'$$, '42501', null, 'cuenta: no cambia location');
select throws_ok($$update reports set kind = 'sighted' where id = 'c2000000-0000-4000-8000-000000000007'$$, '42501', null, 'cuenta: no cambia kind');
select throws_ok($$update reports set hidden_at = null where id = 'c2000000-0000-4000-8000-000000000007'$$, '42501', null, 'cuenta: no cambia hidden_at');
select throws_ok($$update reports set public_after = now() where id = 'c2000000-0000-4000-8000-000000000007'$$, '42501', null, 'cuenta: no cambia public_after');
select lives_ok($$update reports set status = 'active' where id = 'c2000000-0000-4000-8000-000000000007'$$, 'cuenta: reabre su aviso');
select is((select count(*)::int from profiles), 1, 'cuenta: solo lee su perfil');
select is_empty($$update profiles set display_name = 'X' where id = 'b1000000-0000-4000-8000-000000000001' returning 1$$, 'cuenta: no edita perfiles ajenos');
select lives_ok($$update profiles set whatsapp = '+59100000012' where id = 'b1000000-0000-4000-8000-000000000002'$$, 'cuenta: guarda su WhatsApp');
select throws_ok($$select count(*) from flags$$, '42501', null, 'cuenta: flags sin select');
select is((select count(*)::int from report_attributes where report_id = 'c2000000-0000-4000-8000-000000000001'), 0, 'cuenta: no lee atributos de avisos ajenos');
select throws_ok($$insert into report_attributes (report_id, size) values ('c2000000-0000-4000-8000-000000000001', 'small')$$, '42501', null, 'cuenta: no escribe atributos de avisos ajenos');
select lives_ok($$insert into report_attributes (report_id, size) values ('c2000000-0000-4000-8000-000000000007', 'small')$$, 'cuenta: atributos de su aviso');
select throws_ok($$select count(*) from matches$$, '42501', null, 'cuenta: matches cerrada');
reset role;

-- Tope anti-spam: 10 por hora (cuenta E sin avisos) ----------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "b1000000-0000-4000-8000-000000000005", "role": "authenticated", "is_anonymous": false}';
select lives_ok($$insert into reports (kind, location, seen_at) select 'sighted', st_makepoint(-66.157, -17.39)::geography, now() from generate_series(1, 10)$$, 'tope: 10 avisos en una hora');
select throws_ok($$insert into reports (kind, location, seen_at) values ('sighted', st_makepoint(-66.157, -17.39)::geography, now())$$, 'KR001', 'too many reports', 'tope: el 11.º falla');
select lives_ok($$delete from reports$$, 'tope: borra sus avisos');
select throws_ok($$insert into reports (kind, location, seen_at) values ('sighted', st_makepoint(-66.157, -17.39)::geography, now())$$, 'KR001', 'too many reports', 'tope: borrar no devuelve cupo');
reset role;
update private.quota set recent = array(select t - interval '61 minutes' from unnest(recent) t);
set local role authenticated;
select lives_ok($$insert into reports (kind, location, seen_at) values ('sighted', st_makepoint(-66.157, -17.39)::geography, now())$$, 'tope: se libera al pasar la hora');
select throws_ok($$select * from private.quota$$, '42501', null, 'tope: contador no legible');

-- Valores hostiles en columnas insertables (E tiene 1 aviso propio)
select throws_ok($$insert into reports (kind, location, seen_at) values ('sighted', st_makepoint(-66.157, -17.39)::geography, '-infinity')$$, '23514', null, 'seen_at -infinity rechazado');
select throws_ok($$insert into reports (kind, location, seen_at) values ('sighted', st_makepoint('NaN', -17.39)::geography, now())$$, '23514', null, 'location NaN rechazada');
select throws_ok($$insert into reports (kind, verification_question, location, seen_at) values ('lost', E' \n', st_makepoint(-66.157, -17.39)::geography, now())$$, '23514', null, 'pregunta en blanco rechazada');
select throws_ok($$insert into report_attributes (report_id, colors) select id, array_fill('tan'::dog_color, array[9]) from reports$$, '23514', null, 'colors: máximo 8');
select throws_ok($$insert into report_attributes (report_id, colors) select id, array[null]::dog_color[] from reports$$, '23514', null, 'colors: sin nulos');
reset role;

-- Contacto ----------------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "b1000000-0000-4000-8000-000000000002", "role": "authenticated", "is_anonymous": false}';
select throws_ok($$insert into contact_requests (report_id, message) values ('c2000000-0000-4000-8000-000000000001', 'Hola')$$, '42501', null, 'contacto: respuesta obligatoria si hay pregunta');
select throws_ok($$insert into contact_requests (report_id, message, answer) values ('c2000000-0000-4000-8000-000000000001', 'Hola', '   ')$$, '42501', null, 'contacto: respuesta en blanco no vale');
select throws_ok($$insert into contact_requests (report_id, message, answer) values ('c2000000-0000-4000-8000-000000000001', 'Hola', E'\n\t')$$, '42501', null, 'contacto: salto de línea no vale como respuesta');
select throws_ok($$insert into contact_requests (report_id, message, answer) values ('c2000000-0000-4000-8000-000000000007', 'Hola', 'x')$$, '42501', null, 'contacto: sin autosolicitud');
select throws_ok($$insert into contact_requests (report_id, message) values ('c2000000-0000-4000-8000-000000000003', 'Hola')$$, '42501', null, 'contacto: no sobre avistamientos');
select throws_ok($$insert into contact_requests (report_id, message, answer) values ('c2000000-0000-4000-8000-000000000004', 'Hola', 'x')$$, '42501', null, 'contacto: no sobre avisos ocultos');
select throws_ok($$insert into contact_requests (report_id, message, answer) values ('c2000000-0000-4000-8000-000000000006', 'Hola', 'x')$$, '42501', null, 'contacto: no sobre avisos aún no publicados');
select throws_ok($$insert into contact_requests (report_id, message, answer) values ('c2000000-0000-4000-8000-000000000005', 'Hola', 'x')$$, '42501', null, 'contacto: no sobre avisos cerrados');
select throws_ok($$insert into contact_requests (report_id, message, answer) values (gen_random_uuid(), 'Hola', 'x')$$, '42501', null, 'contacto: mismo error para un aviso inexistente');
select throws_ok($$insert into contact_requests (report_id, requester_id, message, answer) values ('c2000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000001', 'Hola', 'x')$$, '42501', null, 'contacto: no elige requester_id');
select throws_ok($$insert into contact_requests (report_id, status, message, answer) values ('c2000000-0000-4000-8000-000000000001', 'accepted', 'Hola', 'x')$$, '42501', null, 'contacto: no elige status');
select lives_ok($$insert into contact_requests (report_id, message, answer) values ('c2000000-0000-4000-8000-000000000001', 'Creo haberlo visto', 'Una mancha')$$, 'contacto: cuenta con respuesta');
select lives_ok($$insert into contact_requests (report_id, message) values ('c2000000-0000-4000-8000-000000000002', 'Es mi perro')$$, 'contacto: refugio sin pregunta');
select lives_ok($$insert into contact_requests (report_id, message) values ('c2000000-0000-4000-8000-000000000008', 'Hola')$$, 'contacto: aviso de autor sin WhatsApp');
select throws_ok($$insert into contact_requests (report_id, message, answer) values ('c2000000-0000-4000-8000-000000000001', 'Otra vez', 'x')$$, '23505', null, 'contacto: un solo pedido por aviso');
select is((select count(*)::int from contact_requests), 3, 'contacto: quien pide ve sus solicitudes');
select throws_ok($$update contact_requests set status = 'accepted'$$, '42501', null, 'contacto: sin update directo');
select is(respond_contact_request((select id from contact_requests where report_id = 'c2000000-0000-4000-8000-000000000001'), true), false, 'contacto: quien pide no responde');
select is(contact_whatsapp((select id from contact_requests where report_id = 'c2000000-0000-4000-8000-000000000001')), null, 'contacto: WhatsApp null mientras está pendiente');
do $$ begin
  perform set_config('t.req1', (select id::text from contact_requests where report_id = 'c2000000-0000-4000-8000-000000000001'), true);
  perform set_config('t.req2', (select id::text from contact_requests where report_id = 'c2000000-0000-4000-8000-000000000002'), true);
  perform set_config('t.req8', (select id::text from contact_requests where report_id = 'c2000000-0000-4000-8000-000000000008'), true);
end $$;
reset role;

-- E (tercero) no ve ni responde ni recibe WhatsApp
set local role authenticated;
set local request.jwt.claims = '{"sub": "b1000000-0000-4000-8000-000000000005", "role": "authenticated", "is_anonymous": false}';
select is((select count(*)::int from contact_requests), 0, 'contacto: un tercero no ve solicitudes');
select is(respond_contact_request(current_setting('t.req1')::uuid, true), false, 'contacto: un tercero no responde');
select is(contact_whatsapp(current_setting('t.req1')::uuid), null, 'contacto: un tercero no recibe WhatsApp');
reset role;

-- A (autor): ve las solicitudes de sus avisos, responde, no recibe el número de quien pide
set local role authenticated;
set local request.jwt.claims = '{"sub": "b1000000-0000-4000-8000-000000000001", "role": "authenticated", "is_anonymous": false}';
select is((select count(*)::int from contact_requests), 2, 'contacto: el autor ve las solicitudes de sus avisos');
select is(contact_whatsapp(current_setting('t.req1')::uuid), null, 'contacto: el autor no recibe WhatsApp por contact_whatsapp');
select is(respond_contact_request(current_setting('t.req1')::uuid, null), false, 'contacto: accept null no decide nada');
select is(respond_contact_request(current_setting('t.req1')::uuid, true), true, 'contacto: el autor acepta');
select is(respond_contact_request(current_setting('t.req1')::uuid, false), false, 'contacto: solo desde pending');
select is(respond_contact_request(current_setting('t.req2')::uuid, false), true, 'contacto: el autor rechaza');
reset role;
select is((select status::text || (decided_at is not null)::text from contact_requests where id = current_setting('t.req1')::uuid), 'acceptedtrue', 'contacto: status y decided_at escritos');

-- D (autor sin WhatsApp): no puede aceptar, sí rechazar
set local role authenticated;
set local request.jwt.claims = '{"sub": "b1000000-0000-4000-8000-000000000004", "role": "authenticated", "is_anonymous": false}';
select is(respond_contact_request(current_setting('t.req8')::uuid, true), false, 'contacto: no se acepta sin WhatsApp del autor');
select is((select status::text from contact_requests where id = current_setting('t.req8')::uuid), 'pending', 'contacto: sigue pendiente');
select is(respond_contact_request(current_setting('t.req8')::uuid, false), true, 'contacto: sin WhatsApp sí se rechaza');
reset role;

-- B: WhatsApp solo aceptado
set local role authenticated;
set local request.jwt.claims = '{"sub": "b1000000-0000-4000-8000-000000000002", "role": "authenticated", "is_anonymous": false}';
select is(contact_whatsapp(current_setting('t.req1')::uuid), '+59100000011', 'contacto: quien pidió recibe el WhatsApp del autor al aceptar');
select is(contact_whatsapp(current_setting('t.req2')::uuid), null, 'contacto: rechazada no entrega WhatsApp');
select is(contact_whatsapp(current_setting('t.req8')::uuid), null, 'contacto: rechazada (autor sin WhatsApp) no entrega nada');
reset role;
-- Con la solicitud ya aceptada, el número sigue siendo solo de quien pidió.
set local role authenticated;
set local request.jwt.claims = '{"sub": "b1000000-0000-4000-8000-000000000005", "role": "authenticated", "is_anonymous": false}';
select is(contact_whatsapp(current_setting('t.req1')::uuid), null, 'contacto: aceptada, un tercero no recibe el WhatsApp');
set local request.jwt.claims = '{"sub": "b1000000-0000-4000-8000-000000000001", "role": "authenticated", "is_anonymous": false}';
select is(contact_whatsapp(current_setting('t.req1')::uuid), null, 'contacto: aceptada, el autor tampoco lo recibe por aquí');
reset role;
update reports set hidden_at = now() where id = 'c2000000-0000-4000-8000-000000000001';
set local role authenticated;
set local request.jwt.claims = '{"sub": "b1000000-0000-4000-8000-000000000002", "role": "authenticated", "is_anonymous": false}';
select is(contact_whatsapp(current_setting('t.req1')::uuid), null, 'contacto: aviso oculto no entrega WhatsApp');
reset role;
update reports set hidden_at = null where id = 'c2000000-0000-4000-8000-000000000001';
update reports set status = 'closed' where id = 'c2000000-0000-4000-8000-000000000002';
update reports set status = 'closed' where id = 'c2000000-0000-4000-8000-000000000001';
set local role authenticated;
set local request.jwt.claims = '{"sub": "b1000000-0000-4000-8000-000000000002", "role": "authenticated", "is_anonymous": false}';
select is(contact_whatsapp(current_setting('t.req1')::uuid), null, 'contacto: cerrar el aviso corta el WhatsApp');
select lives_ok($$insert into flags (target_type, target_id, reason) values ('report', 'c2000000-0000-4000-8000-000000000002', 'cobró y cerró')$$, 'denuncia: quien pidió contacto puede denunciar un aviso cerrado');
select throws_ok($$insert into flags (target_type, target_id, reason) values ('report', 'c2000000-0000-4000-8000-000000000005', 'x')$$, 'P0001', 'flag not allowed', 'denuncia: aviso cerrado sin pedido de contacto no');
reset role;
update reports set status = 'active' where id in ('c2000000-0000-4000-8000-000000000001', 'c2000000-0000-4000-8000-000000000002');

-- A: atributos propios
set local role authenticated;
set local request.jwt.claims = '{"sub": "b1000000-0000-4000-8000-000000000001", "role": "authenticated", "is_anonymous": false}';
select lives_ok($$insert into report_attributes (report_id, size) values ('c2000000-0000-4000-8000-000000000002', 'small')$$, 'dueño: atributos de su aviso');
select is((select count(*)::int from report_attributes), 2, 'dueño: lee sus atributos');
reset role;

-- Denuncias -----------------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "b1000000-0000-4000-8000-000000000002", "role": "authenticated", "is_anonymous": false}';
select lives_ok($$insert into flags (target_type, target_id, reason) values ('report', 'c2000000-0000-4000-8000-000000000001', 'estafa')$$, 'denuncia: aviso visible ajeno');
select throws_ok($$insert into flags (target_type, target_id, reason) values ('report', gen_random_uuid(), 'x')$$, 'P0001', 'flag not allowed', 'denuncia: aviso inexistente');
select throws_ok($$insert into flags (target_type, target_id, reason) values ('report', 'c2000000-0000-4000-8000-000000000004', 'x')$$, 'P0001', 'flag not allowed', 'denuncia: aviso oculto, mismo error que inexistente');
select throws_ok($$insert into flags (target_type, target_id, reason) values ('report', 'c2000000-0000-4000-8000-000000000006', 'x')$$, 'P0001', 'flag not allowed', 'denuncia: aviso no publicado, mismo error');
select throws_ok($$insert into flags (target_type, target_id, reason) values ('report', 'c2000000-0000-4000-8000-000000000007', 'x')$$, 'P0001', 'flag not allowed', 'denuncia: aviso propio, mismo error');
select throws_ok($$insert into flags (target_type, target_id, reason) values ('contact_request', gen_random_uuid(), 'x')$$, 'P0001', 'flag not allowed', 'denuncia: solicitud inexistente, mismo error');
select throws_ok(format($$insert into flags (target_type, target_id, reason) values ('contact_request', %L, 'x')$$, current_setting('t.req1')), 'P0001', 'flag not allowed', 'denuncia: quien pidió no denuncia su propia solicitud');
select throws_ok($$insert into flags (target_type, target_id, reason) values ('report', 'c2000000-0000-4000-8000-000000000001', 'otra vez')$$, '23505', null, 'denuncia: una por persona y objetivo');
select throws_ok($$insert into flags (target_type, target_id, reporter_id, reason) values ('report', 'c2000000-0000-4000-8000-000000000002', 'b1000000-0000-4000-8000-000000000001', 'x')$$, '42501', null, 'denuncia: no elige reporter_id');
select throws_ok($$insert into flags (target_type, target_id, reason, target_author_id) values ('report', 'c2000000-0000-4000-8000-000000000002', 'x', 'b1000000-0000-4000-8000-000000000001')$$, '42501', null, 'denuncia: no escribe target_author_id');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "b1000000-0000-4000-8000-000000000005", "role": "authenticated", "is_anonymous": false}';
select throws_ok(format($$insert into flags (target_type, target_id, reason) values ('contact_request', %L, 'x')$$, current_setting('t.req1')), 'P0001', 'flag not allowed', 'denuncia: un tercero no denuncia una solicitud');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "b1000000-0000-4000-8000-000000000001", "role": "authenticated", "is_anonymous": false}';
select lives_ok(format($$insert into flags (target_type, target_id, reason) values ('contact_request', %L, 'acoso')$$, current_setting('t.req1')), 'denuncia: el autor del aviso denuncia la solicitud');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "b1000000-0000-4000-8000-000000000003", "role": "authenticated", "is_anonymous": true}';
select throws_ok($$insert into flags (target_type, target_id, reason) values ('report', 'c2000000-0000-4000-8000-000000000002', 'x')$$, '42501', null, 'denuncia: sesión anónima no denuncia');
reset role;
select is((select target_author_id from flags where target_id = 'c2000000-0000-4000-8000-000000000001'), 'b1000000-0000-4000-8000-000000000001'::uuid, 'denuncia: target_author_id sale de la fila real');

select * from finish();
rollback;
