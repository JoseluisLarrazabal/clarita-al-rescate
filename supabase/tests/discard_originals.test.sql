-- discard_originals: solo anota los originales propios que ningún aviso usa. Plan: docs/plan-app-m2.md.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(8);
-- Los ayudantes pg_temp corren también como authenticated (se deshace con el rollback).
alter default privileges grant execute on functions to public;

create function pg_temp.u(n int) returns uuid language sql immutable as $$
  select ('b6000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.path(n int, k int) returns text language sql immutable as $$
  select pg_temp.u(n) || '/' || ('e6000000-0000-4000-8000-' || lpad(k::text, 12, '0')) || '.jpg' $$;

insert into auth.users (id, instance_id, aud, role, email, is_anonymous)
select pg_temp.u(n), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  'descarte' || n || '@example.com', false
from generate_series(1, 2) n;
delete from storage_deletions;
insert into storage.objects (bucket_id, name, owner_id)
select 'originals', pg_temp.path(n, k), pg_temp.u(n)::text from generate_series(1, 2) n, generate_series(1, 3) k;
-- El 3 del usuario 1 ya es de un aviso.
insert into reports (id, author_id, kind, location, seen_at)
values ('c6000000-0000-4000-8000-000000000001', pg_temp.u(1), 'lost',
  extensions.st_point(-66.157, -17.3938)::extensions.geography, now());
insert into report_photos (report_id, position, storage_path)
values ('c6000000-0000-4000-8000-000000000001', 0, pg_temp.path(1, 3));

select set_config('request.jwt.claims', '{"role": "anon"}', true), set_config('role', 'anon', true);
select throws_ok($$select discard_originals('{x}')$$, '42501', null, 'sin sesión no se llama');

select set_config('request.jwt.claims',
  json_build_object('sub', pg_temp.u(1), 'role', 'authenticated', 'is_anonymous', true)::text, true),
  set_config('role', 'authenticated', true);
select is(discard_originals(array[pg_temp.path(1, 1), pg_temp.path(1, 3), pg_temp.path(2, 1), 'no/existe.jpg']), 1,
  'solo el propio sin usar: ni el usado, ni el ajeno, ni el que no está');
select is(discard_originals(array[pg_temp.path(1, 1)]), 0, 'repetir no duplica');
select is(discard_originals(null), 0, 'sin rutas no hace nada');
select throws_ok($$select * from storage_deletions$$, '42501', null, 'la cola sigue sin lectura');

select set_config('role', 'none', true), set_config('request.jwt.claims', '', true);
select results_eq($$select storage_path from storage_deletions$$, array[pg_temp.path(1, 1)], 'quedó en la cola');
select ok(exists (select 1 from storage_cleanup() c where c.name = pg_temp.path(1, 1)),
  'la limpieza lo borra sin esperar 24 h');
select ok(not exists (select 1 from storage_cleanup() c where c.name in (pg_temp.path(1, 2), pg_temp.path(1, 3))),
  'los demás siguen');
select * from finish();
rollback;
