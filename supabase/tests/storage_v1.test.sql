-- Storage v1 (CLA-23). La subida real (tamaño, tipo) la valida storage-api: se prueba por HTTP, no aquí.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(33);

insert into auth.users (id, instance_id, aud, role, email, is_anonymous)
select ('b3000000-0000-4000-8000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'st' || n || '@example.com', n = 2
from generate_series(1, 2) n;
delete from reports;
insert into reports (id, author_id, kind, location, seen_at) values
  ('c3000000-0000-4000-8000-000000000001', 'b3000000-0000-4000-8000-000000000001', 'lost', st_makepoint(-66.157, -17.3938)::geography, now()),
  ('c3000000-0000-4000-8000-000000000002', 'b3000000-0000-4000-8000-000000000002', 'sighted', st_makepoint(-66.157, -17.3938)::geography, now());
-- Ruta de prueba: <uid>/<uuid n>.jpg
create function pg_temp.path(u int, n int, ext text default 'jpg') returns text language sql as $$
  select 'b3000000-0000-4000-8000-00000000000' || u || '/d3000000-0000-4000-8000-' || lpad(n::text, 12, '0') || '.' || ext $$;
create function pg_temp.up(path text, bucket text default 'originals') returns text language sql as $$
  select format('insert into storage.objects (bucket_id, name, owner_id) values (%L, %L, auth.uid()::text)', bucket, path) $$;
grant execute on function pg_temp.path(int, int, text), pg_temp.up(text, text) to anon, authenticated;

-- Buckets
select results_eq($$select id, public, file_size_limit, allowed_mime_types from storage.buckets where id in ('originals', 'photos') order by id$$,
  $$values ('originals', false, 3145728::bigint, '{image/jpeg,image/png,image/webp}'::text[]), ('photos', true, 204800::bigint, '{image/webp,image/jpeg}'::text[])$$, 'buckets: privacidad, tamaño y tipos');
select is((select array_agg(policyname::text || ':' || cmd) from pg_policies where schemaname = 'storage' and tablename = 'objects'), array['originals_insert:INSERT'], 'storage.objects: una sola política, de insert');

-- anon
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select throws_ok(pg_temp.up(pg_temp.path(1, 1)), '42501', null, 'anon no sube');
reset role;

-- Sesión anónima: sube a su prefijo y a ningún otro lado
set local role authenticated;
set local request.jwt.claims = '{"sub": "b3000000-0000-4000-8000-000000000002", "role": "authenticated", "is_anonymous": true}';
select lives_ok(pg_temp.up(pg_temp.path(2, 1)), 'sube a su prefijo');
select throws_ok(pg_temp.up(pg_temp.path(1, 1)), '42501', null, 'no sube al prefijo de otro');
select throws_ok(pg_temp.up(pg_temp.path(2, 2), 'photos'), '42501', null, 'no escribe en el bucket público');
select throws_ok(pg_temp.up('d3000000-0000-4000-8000-000000000001.jpg'), '42501', null, 'no sube a la raíz');
select throws_ok(pg_temp.up(pg_temp.path(2, 2, 'svg')), '42501', null, 'extensión no permitida');
select throws_ok(pg_temp.up('b3000000-0000-4000-8000-000000000002/../x.jpg'), '42501', null, 'ruta fuera de formato');
select is((select count(*)::int from storage.objects where bucket_id = 'originals'), 0, 'no lista originales, ni los suyos');

-- Fila de la foto
select lives_ok(format($$insert into report_photos (report_id, position, storage_path) values ('c3000000-0000-4000-8000-000000000002', 0, %L)$$, pg_temp.path(2, 1)), 'foto en su aviso');
select throws_ok(format($$insert into report_photos (report_id, position, storage_path) values ('c3000000-0000-4000-8000-000000000001', 0, %L)$$, pg_temp.path(2, 1)), '42501', null, 'no agrega fotos a un aviso ajeno');
select throws_ok(format($$insert into report_photos (report_id, position, storage_path) values ('c3000000-0000-4000-8000-000000000002', 1, %L)$$, pg_temp.path(2, 9)), '42501', null, 'el original debe existir');
select throws_ok($$insert into report_photos (report_id, position, storage_path, public_path) values ('c3000000-0000-4000-8000-000000000002', 1, 'x', 'y')$$, '42501', null, 'no escribe public_path');
select throws_ok($$update report_photos set process_status = 'done'$$, '42501', null, 'no cambia el estado del proceso');
select throws_ok($$select storage_path from report_photos$$, '42501', null, 'no lee storage_path');
select is((select process_status::text from report_photos), 'pending', 've el estado de su foto');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "b3000000-0000-4000-8000-000000000001", "role": "authenticated", "is_anonymous": false}';
select is((select count(id)::int from report_photos), 0, 'no ve filas de fotos ajenas');
select is_empty($$delete from report_photos returning id$$, 'no borra fotos ajenas');
select throws_ok(format($$insert into report_photos (report_id, position, storage_path) values ('c3000000-0000-4000-8000-000000000001', 0, %L)$$, pg_temp.path(2, 1)), '42501', null, 'no usa el original de otro');
reset role;

-- Tope de 5 por aviso y de 50 originales vivos
select throws_ok($$insert into report_photos (report_id, position, storage_path) values ('c3000000-0000-4000-8000-000000000002', 5, 'p5')$$, '23514', null, 'posición máxima 4 (5 fotos)');
select throws_ok($$insert into report_photos (report_id, position, storage_path) values ('c3000000-0000-4000-8000-000000000002', 0, 'p0')$$, '23505', null, 'una foto por posición');
insert into storage.objects (bucket_id, name, owner_id) select 'originals', pg_temp.path(2, n), 'b3000000-0000-4000-8000-000000000002' from generate_series(100, 148) n;
set local role authenticated;
set local request.jwt.claims = '{"sub": "b3000000-0000-4000-8000-000000000002", "role": "authenticated", "is_anonymous": true}';
select throws_ok(pg_temp.up(pg_temp.path(2, 3)), '42501', 'too many originals', 'tope de 50 originales vivos');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "b3000000-0000-4000-8000-000000000001", "role": "authenticated", "is_anonymous": false}';
select throws_ok(pg_temp.up('b3000000-0000-4000-8000-00000000000_/d3000000-0000-4000-8000-000000000001.jpg'), '42501', 'new row violates row-level security policy for table "objects"', 'comodines en la ruta no cuentan archivos ajenos');
reset role;
-- storage-api inserta como superusuario (URL firmadas, TUS): el tope no puede depender de la política.
select throws_ok($$insert into storage.objects (bucket_id, name) values ('originals', pg_temp.path(2, 4))$$, '42501', 'too many originals', 'el tope vale también sin RLS');
insert into storage.objects (bucket_id, name, user_metadata) values ('originals', pg_temp.path(1, 7), '{"x": "basura"}');
select is((select user_metadata from storage.objects where name = pg_temp.path(1, 7)), null, 'user_metadata del cliente no se guarda');

-- Salida pública: solo fotos procesadas, en orden
insert into report_photos (report_id, position, storage_path, public_path, embedding, model_version, process_status)
select 'c3000000-0000-4000-8000-000000000001', p, 'o' || p, 'pub' || p, array_fill(1::real, array[384])::vector, 'm', 'done' from unnest(array[2, 1]) p;
insert into report_photos (report_id, position, storage_path, public_path) values ('c3000000-0000-4000-8000-000000000001', 0, 'o0', 'pub0');
alter table reports disable trigger reports_before_write;
update reports set public_after = now() - interval '2 hours';
alter table reports enable trigger reports_before_write;
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select is((select photo_paths from get_report('c3000000-0000-4000-8000-000000000001')), array['pub1', 'pub2'], 'get_report: fotos procesadas en orden, sin la pendiente');
select is((select photo_paths from get_report('c3000000-0000-4000-8000-000000000002')), '{}'::text[], 'get_report: sin fotos procesadas = lista vacía');
select results_eq($$select id, photo_path from search_reports(-17.3938, -66.157, 1000)$$,
  $$values ('c3000000-0000-4000-8000-000000000001'::uuid, 'pub1'), ('c3000000-0000-4000-8000-000000000002'::uuid, null)$$, 'search_reports: primera foto procesada o null');
reset role;

-- Borrar la foto encola sus archivos
set local role authenticated;
set local request.jwt.claims = '{"sub": "b3000000-0000-4000-8000-000000000002", "role": "authenticated", "is_anonymous": true}';
select lives_ok($$delete from report_photos where position = 0$$, 'borra su foto');
select throws_ok(format($$insert into report_photos (report_id, position, storage_path) values ('c3000000-0000-4000-8000-000000000002', 1, %L)$$, pg_temp.path(2, 1)), '42501', null, 'no reusa un original que espera borrado');
reset role;
select is((select count(*)::int from storage_deletions where storage_path = pg_temp.path(2, 1)), 1, 'el original queda en la cola de borrado');

-- La denuncia guarda las fotos que se veían
insert into flags (target_type, target_id, reporter_id, reason)
values ('report', 'c3000000-0000-4000-8000-000000000001', 'b3000000-0000-4000-8000-000000000002', 'foto');
select is((select target_snapshot -> 'photos' from flags where target_id = 'c3000000-0000-4000-8000-000000000001'), '["pub1", "pub2"]'::jsonb, 'denuncia: copia de las fotos públicas');

select * from finish();
rollback;
