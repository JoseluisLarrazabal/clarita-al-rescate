-- Pipeline v1 (CLA-46 a CLA-49). La concurrencia real (dos conexiones) está en supabase/scripts/concurrency.sh.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(86);

delete from reports;
delete from flags;
delete from storage_deletions;
delete from vault.secrets where name like 'process\_photo%';
set constraints all immediate; -- el trigger de reapertura es diferido: aquí no hay commit

insert into auth.users (id, instance_id, aud, role, email)
select ('b4000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated',
  'authenticated', 'pl' || n || '@example.com'
from generate_series(1, 90) n;

-- Ayudantes. Los avisos se crean por SQL; public_after se adelanta con el trigger apagado.
create function pg_temp.u(n int) returns uuid language sql as $$
  select ('b4000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.r(n int) returns uuid language sql as $$
  select ('c4000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.p(n int) returns uuid language sql as $$
  select ('e4000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
-- cells: celdas de 0,003° (~332 m) al norte del punto base.
create function pg_temp.report(n int, k report_kind, author int default 2, cells int default 0,
  seen timestamptz default now() - interval '2 days', off float8 default 0) returns void language sql as $$
  insert into reports (id, author_id, kind, location, seen_at)
  values (pg_temp.r(n), pg_temp.u(author), k,
    st_setsrid(st_makepoint(-66.1575, -17.3955 + cells * 0.003 + off), 4326)::geography, seen) $$;
create function pg_temp.age(n int, after timestamptz default now() - interval '1 hour') returns void language sql as $$
  alter table reports disable trigger reports_before_write;
  update reports set public_after = after where id = pg_temp.r(n);
  alter table reports enable trigger reports_before_write $$;
create function pg_temp.public(n int, k report_kind, author int default 2, cells int default 0,
  seen timestamptz default now() - interval '2 days', off float8 default 0) returns void language sql as $$
  select pg_temp.report(n, k, author, cells, seen, off);
  select pg_temp.age(n) $$;
create function pg_temp.photo(n int, report int, pos int default 0) returns void language sql as $$
  insert into report_photos (id, report_id, position, storage_path)
  values (pg_temp.p(n), pg_temp.r(report), pos, 'pt-' || n) $$;
create function pg_temp.v(a int) returns vector language sql as $$
  select array_agg(case when i = a then 1.0 else 0.0 end order by i)::vector from generate_series(1, 384) i $$;
create function pg_temp.complete(n int, dim int default 1, model text default 'm1') returns boolean language sql as $$
  select complete_photo(pg_temp.p(n), 'pt-pub-' || n, null, pg_temp.v(dim), model) $$;
create function pg_temp.done(n int, report int, dim int default 1, model text default 'm1', pos int default 0)
returns boolean language sql as $$
  select pg_temp.photo(n, report, pos);
  select pg_temp.complete(n, dim, model) $$;
create function pg_temp.matched(a int, b int) returns boolean language sql as $$
  select exists (select 1 from matches where lost_report_id = pg_temp.r(a) and other_report_id = pg_temp.r(b)) $$;

-- Permisos: nada ejecutable por la app ----------------------------------------------------------
select is((select count(*)::int
  from unnest(array['public.claim_photos(integer)', 'public.complete_photo(uuid,text,real[],extensions.vector,text)',
      'public.storage_cleanup()', 'private.match_reports(uuid)', 'private.create_matches(uuid)',
      'private.reports_rematch()', 'private.call_process_photo(text)', 'private.process_photos_tick()']) f,
    unnest(array['anon', 'authenticated']) role
  where has_function_privilege(role, f, 'execute')), 0, 'anon y authenticated no ejecutan nada del pipeline');
select ok(has_function_privilege('service_role', 'public.claim_photos(integer)', 'execute')
  and has_function_privilege('service_role', 'public.complete_photo(uuid,text,real[],extensions.vector,text)', 'execute')
  and has_function_privilege('service_role', 'public.storage_cleanup()', 'execute'), 'service_role ejecuta las tres públicas');
set local role authenticated;
select throws_ok($$select * from claim_photos(1)$$, '42501', null, 'authenticated: claim_photos denegado');
select throws_ok($$select private.process_photos_tick()$$, '42501', null, 'authenticated: el tick denegado');
reset role;
select results_eq($$select jobname::text, schedule::text, command from cron.job where jobname in ('process-photos', 'storage-cleanup') order by 1$$,
  $v$values ('process-photos', '* * * * *', 'select private.process_photos_tick()'),
    ('storage-cleanup', '23 * * * *', $c$delete from cron.job_run_details where end_time < now() - interval '7 days';
    select private.call_process_photo('?task=cleanup')$c$)$v$, 'trabajos de pg_cron: horario y orden');
select hasnt_index('public', 'report_photos', 'report_photos_embedding_idx', 'sin índice vectorial: nada lo usa');

-- claim_photos ----------------------------------------------------------------------------------
select pg_temp.public(n, 'lost') from generate_series(1, 9) n;
-- A cada lado del límite de "público": la tanda anterior ya cerró; la actual todavía no.
select pg_temp.age(1, date_bin('15 minutes', now(), timestamptz '2000-01-01Z') - interval '1 second');
select pg_temp.age(2, date_bin('15 minutes', now(), timestamptz '2000-01-01Z'));
update reports set hidden_at = now() where id = pg_temp.r(3);
update reports set status = 'closed' where id = pg_temp.r(4);
update reports set status = 'reunited' where id = pg_temp.r(5);
select pg_temp.photo(n, n) from generate_series(1, 9) n;
update report_photos set process_status = 'done', public_path = 'x', embedding = pg_temp.v(1), model_version = 'm1'
  where id = pg_temp.p(6);
update report_photos set process_status = 'rejected' where id = pg_temp.p(7);
update report_photos set process_status = 'failed' where id = pg_temp.p(8);
update report_photos set next_attempt_at = now() + interval '1 second' where id = pg_temp.p(9);

select is((select count(*)::int from claim_photos(0)), 0, 'claim(0) no toma nada');
create temp table first_claim as select * from claim_photos(1);
select is((select count(*)::int from first_claim), 1, 'claim(1) toma una sola');
create temp table rest as select * from claim_photos(10);
select is((select array_agg(id order by id) from (select id from first_claim union all select id from rest) t),
  array[pg_temp.p(1), pg_temp.p(8)], 'solo avisos públicos y activos con foto pending o failed y en fecha');
select is((select storage_path from first_claim union select storage_path from rest order by 1 limit 1), 'pt-1', 'devuelve la ruta');
select is((select count(*)::int from claim_photos(10)), 0, 'no reclama dos veces');
update report_photos set next_attempt_at = now() where id = pg_temp.p(9);
select is((select id from claim_photos(10)), pg_temp.p(9), 'next_attempt_at = ahora ya se toma');

-- Orden: tanda de 15 min y después id; nunca la hora exacta de inserción. Las filas se actualizan en
-- un orden distinto al esperado, para que tampoco salga solo por el orden físico o el del índice.
update report_photos set process_status = 'rejected';
create temp table bins as select date_bin('15 minutes', now(), timestamptz '2000-01-01Z') as b;
create function pg_temp.due(n int, at timestamptz) returns void language sql as $$
  update report_photos set process_status = 'pending', attempts = 0, next_attempt_at = at where id = pg_temp.p(n) $$;
select pg_temp.due(9, b - interval '1 hour' + interval '1 minute') from bins; -- misma tanda, id mayor, llegó antes
select pg_temp.due(8, b - interval '1 hour' + interval '2 minutes') from bins;
select pg_temp.due(1, b - interval '30 minutes') from bins; -- tanda posterior, id menor
create temp table claimed (turn serial, id uuid);
insert into claimed (id) select id from claim_photos(1);
insert into claimed (id) select id from claim_photos(1);
insert into claimed (id) select id from claim_photos(1);
select is((select array_agg(id order by turn) from claimed), array[pg_temp.p(8), pg_temp.p(9), pg_temp.p(1)],
  'orden: tanda de next_attempt_at y después id, no la hora exacta');
update report_photos set process_status = 'rejected' where id in (pg_temp.p(8), pg_temp.p(9));

-- Backoff: tras el intento k, la siguiente fecha queda a 5, 15, 60 y 240 min (5.º: en 0, 5, 20, 80 y 320).
create function pg_temp.backoff(prev int) returns interval language sql as $$
  update report_photos set process_status = 'pending', attempts = prev, next_attempt_at = now() where id = pg_temp.p(1);
  select * from claim_photos(1);
  select next_attempt_at - now() from report_photos where id = pg_temp.p(1) $$;
select is(pg_temp.backoff(0), interval '5 minutes', 'intento 1: 5 min');
select is(pg_temp.backoff(1), interval '15 minutes', 'intento 2: 15 min');
select is(pg_temp.backoff(2), interval '60 minutes', 'intento 3: 60 min');
select is(pg_temp.backoff(3), interval '240 minutes', 'intento 4: 240 min');
select is(pg_temp.backoff(4), interval '240 minutes', 'intento 5: 240 min');
update report_photos set attempts = 2, next_attempt_at = now() where id = pg_temp.p(1);
select is((select attempts::int from claim_photos(1)), 3, 'devuelve el intento ya contado');
update report_photos set attempts = 5 where id = pg_temp.p(1);
select is((select attempts::int from report_photos where id = pg_temp.p(1)), 5, 'cuenta el intento al reclamar');
update report_photos set next_attempt_at = now() where id = pg_temp.p(1);
select is((select count(*)::int from claim_photos(10)), 0, 'con 5 intentos no se vuelve a tomar');

-- Tick y Vault -----------------------------------------------------------------------------------
update report_photos set process_status = 'pending', attempts = 4 where id = pg_temp.p(8);
update report_photos set process_status = 'pending', attempts = 5, next_attempt_at = now() + interval '1 second'
  where id = pg_temp.p(9);
create temp table queued as select count(*) n from net.http_request_queue;
update report_photos set next_attempt_at = now() where id = pg_temp.p(8);
select lives_ok($$select private.process_photos_tick()$$, 'sin secretos en Vault el tick no falla');
select lives_ok($$select private.call_process_photo('?task=cleanup')$$, 'sin secretos la limpieza no falla');
select is((select count(*) from net.http_request_queue), (select n from queued), 'sin secretos no llama a nadie');
select is((select process_status::text from report_photos where id = pg_temp.p(1)), 'failed', '5 intentos y la función murió: failed');
select is((select process_status::text from report_photos where id = pg_temp.p(9)), 'pending', '5.º intento aún en curso: se espera');
select is((select process_status::text from report_photos where id = pg_temp.p(8)), 'pending', '4 intentos: sigue pending');
select ok(vault.create_secret('http://fn.invalid/process-photo', 'process_photo_url') is not null
  and vault.create_secret('s3cr3t-de-prueba', 'process_photo_secret') is not null, 'secretos de prueba en Vault');
select private.process_photos_tick();
select results_eq($$select url, headers ->> 'Authorization', timeout_milliseconds from net.http_request_queue order by id desc limit 1$$,
  $$values ('http://fn.invalid/process-photo', 'Bearer s3cr3t-de-prueba', 150000)$$, 'con fotos listas llama a la función con su secreto');
update report_photos set process_status = 'rejected';
update queued set n = (select count(*) from net.http_request_queue);
select private.process_photos_tick();
select is((select count(*) from net.http_request_queue), (select n from queued), 'sin fotos listas no llama');
update report_photos set process_status = 'pending', attempts = 0, next_attempt_at = now() where id = pg_temp.p(3); -- aviso oculto
update queued set n = (select count(*) from net.http_request_queue);
select private.process_photos_tick();
select is((select count(*) from net.http_request_queue), (select n from queued), 'foto de un aviso no público: no llama');
update report_photos set process_status = 'rejected' where id = pg_temp.p(3);
update report_photos set process_status = 'failed', attempts = 5, next_attempt_at = now() where id = pg_temp.p(1); -- aviso público
select private.process_photos_tick();
select is((select count(*) from net.http_request_queue), (select n from queued), 'foto sin intentos: no llama');
select private.call_process_photo('?task=cleanup');
select is((select url from net.http_request_queue order by id desc limit 1), 'http://fn.invalid/process-photo?task=cleanup', 'limpieza: misma función');

-- complete_photo ---------------------------------------------------------------------------------
delete from reports;
select pg_temp.public(1, 'lost', 1);
select pg_temp.photo(1, 1);
select is(complete_photo(pg_temp.p(1), 'pt-pub-1', '{1,2,3,4}', pg_temp.v(1), 'm1'), true, 'completa');
select results_eq($$select process_status::text, public_path, bbox, model_version, embedding = pg_temp.v(1) from report_photos$$,
  $$values ('done', 'pt-pub-1', '{1,2,3,4}'::real[], 'm1', true)$$, 'guarda todo');
select is(complete_photo(pg_temp.p(1), 'otra', null, pg_temp.v(2), 'm2'), false, 'ya done: false');
select is((select public_path from report_photos), 'pt-pub-1', 'ya done: no se pisa');
select is(pg_temp.complete(99), false, 'fila que no existe (borrada a mitad): false');
select pg_temp.photo(2, 1, 1);
update report_photos set process_status = 'rejected' where id = pg_temp.p(2);
select is(pg_temp.complete(2), false, 'rejected: false');
update report_photos set process_status = 'failed' where id = pg_temp.p(2);
select is(pg_temp.complete(2), true, 'failed reintentada: true');

-- El autor cierra u oculto a mitad: la foto queda done, pero sin coincidencias.
select pg_temp.public(2, 'sighted');
select pg_temp.public(3, 'sighted');
select pg_temp.photo(3, 2);
select pg_temp.photo(4, 3);
update reports set status = 'closed' where id = pg_temp.r(2);
update reports set hidden_at = now() where id = pg_temp.r(3);
select ok(pg_temp.complete(3) and pg_temp.complete(4), 'cerrado y oculto a mitad: se completa');
select is((select count(*)::int from matches), 0, 'y no genera coincidencias');

-- Coincidencias: cada filtro, a cada lado del límite ---------------------------------------------
delete from reports;
-- Aviso perdido L (1), visto hace 100 días.
select pg_temp.public(1, 'lost', 1, 0, date_bin('15 minutes', now() - interval '100 days', timestamptz '2000-01-01Z'));
select pg_temp.done(1, 1);
-- Al inicio de una tanda: las coincidencias comparan las dos fechas redondeadas a 15 min.
create temp table d as select date_bin('15 minutes', now() - interval '100 days', timestamptz '2000-01-01Z') as lost;
create function pg_temp.cand(n int, k report_kind default 'sighted', cells int default 0,
  after_loss interval default '1 day', author int default null, model text default 'm1') returns boolean language sql as $$
  select pg_temp.public(n, k, coalesce(author, n), cells, (select lost from d) + after_loss);
  select pg_temp.done(n, n, 1, model);
  select pg_temp.matched(1, n) $$;

select ok(pg_temp.cand(10), 'perdido ↔ visto');
select is((select score from matches where other_report_id = pg_temp.r(10)),
  (0.7 + 0.2 + 0.1 * exp(-1.0 / 14))::real, 'score: coseno 1, 0 km, 1 día');
select ok(pg_temp.cand(11, 'sheltered'), 'perdido ↔ acogido');
select ok(not pg_temp.cand(12, 'community'), 'community no participa');
select ok(not pg_temp.cand(13, 'lost'), 'perdido ↔ perdido no');
select ok(not pg_temp.cand(14, author => 1), 'mismo autor no');
select ok(not pg_temp.cand(15, model => 'm2'), 'otra model_version no');
select is((select max(st_distance(a.public_location, b.public_location))::int / 100 from reports a, reports b
  where a.id = pg_temp.r(1) and b.id = pg_temp.r(10)), 0, 'misma celda: 0 m');
select ok(pg_temp.cand(16, cells => 30), 'a ~9,95 km sí');
select ok(not pg_temp.cand(17, cells => 31), 'a ~10,29 km no');
select ok(pg_temp.cand(18, after_loss => '60 days'), '60 días después sí');
select ok(not pg_temp.cand(19, after_loss => '60 days 15 minutes'), '60 días y una tanda más no');
select ok(pg_temp.cand(20, after_loss => '-1 day'), 'visto 1 día antes de la pérdida sí');
select ok(not pg_temp.cand(21, after_loss => interval '-1 day -1 second'), 'visto 1 día y una tanda antes no');
-- Misma tanda, mismo resultado y mismo score: la hora exacta no se puede deducir.
select ok(pg_temp.cand(22, after_loss => '60 days 14 minutes 59 seconds') and pg_temp.cand(23, after_loss => '-1 day 14 minutes 59 seconds'),
  'fin de la tanda límite: igual que su inicio');
select is((select array_agg(score order by other_report_id) from matches where other_report_id in (pg_temp.r(22), pg_temp.r(23))),
  (select array_agg(score order by other_report_id) from matches where other_report_id in (pg_temp.r(18), pg_temp.r(20))),
  'dos seen_at de la misma tanda: mismo score');
delete from reports where id in (pg_temp.r(22), pg_temp.r(23));
-- Igual si la que se mueve es la del perdido, que es la que controla quien ataca.
create temp table antes as select other_report_id, score from matches where lost_report_id = pg_temp.r(1);
delete from matches;
update reports set seen_at = (select lost from d) + interval '14 minutes 59 seconds' where id = pg_temp.r(1);
select private.create_matches(pg_temp.r(1));
select results_eq($$select other_report_id, score from matches where lost_report_id = pg_temp.r(1) order by 1$$, $$select * from antes order by 1$$,
  'mover la seen_at del perdido dentro de su tanda no cambia nada');
update reports set seen_at = (select lost from d) where id = pg_temp.r(1);
-- El mismo límite cuando el que se procesa es el perdido (la otra rama).
delete from matches;
select private.create_matches(pg_temp.r(1));
select is((select array_agg(right(other_report_id::text, 2)::int order by other_report_id) from matches), array[10, 11, 16, 18, 20],
  'procesar el perdido da los mismos pares');
update matches set status = 'rejected' where other_report_id = pg_temp.r(10);
select private.create_matches(pg_temp.r(1));
select private.create_matches(pg_temp.r(10));
select results_eq($$select count(*)::int, count(*) filter (where status = 'rejected')::int from matches
    where lost_report_id = pg_temp.r(1)$$,
  $$values (5, 1)$$, 'idempotente: ni duplica ni pisa la decisión');

-- El otro aviso debe ser público y tener foto procesada.
delete from reports where id <> pg_temp.r(1);
select pg_temp.report(30, 'sighted', 2, 0, (select lost from d));
select pg_temp.done(30, 30);
select ok(not pg_temp.matched(1, 30), 'avistamiento que aún no es público: sin coincidencia');
select pg_temp.public(31, 'sighted', 2, 0, (select lost from d));
select pg_temp.photo(31, 31);
select private.create_matches(pg_temp.r(1));
select ok(not pg_temp.matched(1, 31), 'foto del otro sin procesar: sin coincidencia');
select pg_temp.report(32, 'lost', 2, 0, (select lost from d));
select pg_temp.done(32, 32);
select pg_temp.public(33, 'sighted', 1, 0, (select lost from d));
select pg_temp.done(33, 33);
select ok(not pg_temp.matched(32, 33), 'perdido que aún no es público: sin coincidencia');

-- "Público" va en línea en match_reports: el mismo límite de tanda que private.is_public.
delete from reports where id <> pg_temp.r(1);
select pg_temp.public(34, 'sighted', 34, 0, (select lost from d));
select pg_temp.public(35, 'sighted', 35, 0, (select lost from d));
select pg_temp.age(34, date_bin('15 minutes', now(), timestamptz '2000-01-01Z') - interval '1 second');
select pg_temp.age(35, date_bin('15 minutes', now(), timestamptz '2000-01-01Z'));
select pg_temp.done(34, 34);
select pg_temp.done(35, 35);
select private.create_matches(pg_temp.r(1)); -- con las dos fotos ya procesadas
select ok(pg_temp.matched(1, 34) and not pg_temp.matched(1, 35), 'público: la tanda anterior sí, la actual todavía no');

-- Distancia con public_location, nunca con el punto exacto (delataría dónde está la casa).
delete from reports;
select pg_temp.public(1, 'lost', 1, 0, now() - interval '100 days', -0.0014); -- borde sur de su celda
select pg_temp.done(1, 1);
select ok(st_distance(a.location, b.location) > 10000 and st_distance(a.public_location, b.public_location) < 10000,
    'el par está dentro de 10 km por celdas y fuera por punto exacto')
  from reports a, (select st_setsrid(st_makepoint(-66.1575, -17.3955 + 30 * 0.003 + 0.0014), 4326)::geography as location,
    st_setsrid(st_makepoint(-66.1575, -17.3955 + 30 * 0.003), 4326)::geography as public_location) b
  where a.id = pg_temp.r(1);
select pg_temp.public(36, 'sighted', 36, 30, (select lost from d), 0.0014);
select pg_temp.done(36, 36);
select ok(pg_temp.matched(1, 36), 'el límite de 10 km se mide entre celdas');
select pg_temp.public(37, 'sighted', 37, 2, (select lost from d), -0.0014);
select pg_temp.public(38, 'sighted', 38, 2, (select lost from d), 0.0014);
select pg_temp.done(37, 37);
select pg_temp.done(38, 38);
select is((select score from matches where other_report_id = pg_temp.r(37)),
  (select score from matches where other_report_id = pg_temp.r(38)), 'dos puntos de la misma celda: mismo score');

-- Coseno = el máximo entre las fotos; distancia y tiempo bajan el score.
delete from reports where id <> pg_temp.r(1);
select pg_temp.public(40, 'sighted', 2, 30, (select lost from d) + interval '14 days');
select pg_temp.photo(40, 40, 0);
select pg_temp.photo(41, 40, 1);
update report_photos set process_status = 'done', public_path = 'x', embedding = pg_temp.v(2), model_version = 'm1'
  where id = pg_temp.p(40);
select pg_temp.complete(41, 1);
select is((select score from matches where other_report_id = pg_temp.r(40)),
  (select (0.7 + 0.2 * exp(-st_distance(a.public_location, b.public_location) / 2000) + 0.1 * exp(-1.0))::real
    from reports a, reports b where a.id = pg_temp.r(1) and b.id = pg_temp.r(40)),
  'máximo coseno entre fotos, decaimiento por 2 km y 14 días');

-- Score: sube con una foto mejor, también en un par decidido; la decisión no se toca.
delete from reports;
select pg_temp.public(1, 'lost', 1, 0, now() - interval '100 days');
select pg_temp.done(1, 1);
select pg_temp.public(n, 'sighted', n, 0, (select lost from d)) from unnest(array[41, 42]) n;
select pg_temp.done(n, n, 2) from unnest(array[41, 42]) n; -- primera foto: nada que ver
update matches set status = 'confirmed', decided_by = pg_temp.u(1), decided_at = '2026-01-01Z'
  where other_report_id = pg_temp.r(42);
create temp table before as select other_report_id, score from matches;
select pg_temp.done(n + 100, n, 1, 'm1', 1) from unnest(array[41, 42]) n; -- segunda foto: idéntica
select is((select score from matches where other_report_id = pg_temp.r(41)), 1::real, 'sugerida: sube al mejor score');
select results_eq($$select status::text, decided_by, decided_at, score from matches where other_report_id = pg_temp.r(42)$$,
  $$values ('confirmed', pg_temp.u(1), '2026-01-01Z'::timestamptz, 1::real)$$,
  'decidida: sube el score; estado, autor y fecha no cambian');
delete from report_photos where id = pg_temp.p(141);
select private.create_matches(pg_temp.r(1));
select is((select score from matches where other_report_id = pg_temp.r(41)), 1::real, 'un score peor no lo baja');

-- Reapertura: cerrado u oculto al completar no genera coincidencias; al volver, sí.
delete from reports where id <> pg_temp.r(1);
select pg_temp.public(43, 'sighted', 43, 0, (select lost from d));
select pg_temp.public(44, 'sighted', 44, 0, (select lost from d));
select pg_temp.photo(43, 43);
select pg_temp.photo(44, 44);
update reports set status = 'closed' where id = pg_temp.r(43);
update reports set hidden_at = now() where id = pg_temp.r(44);
select pg_temp.complete(43);
select pg_temp.complete(44);
select ok(not pg_temp.matched(1, 43) and not pg_temp.matched(1, 44), 'cerrado u oculto: nada todavía');
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(43), 'role', 'authenticated')::text, true),
  set_config('clarita.rid', pg_temp.r(43)::text, true);
set local role authenticated; -- como lo hace la app: el trigger corre con sus propios permisos
update reports set status = 'active' where id = current_setting('clarita.rid')::uuid;
reset role;
select set_config('request.jwt.claims', '', true); -- sin sesión: lo demás no cuenta para el tope
select ok(pg_temp.matched(1, 43), 'su autor lo reabre: aparece la coincidencia');
update reports set hidden_at = null where id = pg_temp.r(44);
select ok(pg_temp.matched(1, 44), 'moderación lo muestra de nuevo: aparece la coincidencia');
delete from matches;
update reports set name = 'x', status = 'active' where id = pg_temp.r(43);
select is((select count(*)::int from matches), 0, 'editar un aviso que ya estaba visible no recalcula');
update reports set status = 'closed' where id = pg_temp.r(1);
update reports set status = 'active' where id = pg_temp.r(1);
select ok(pg_temp.matched(1, 43) and pg_temp.matched(1, 44), 'reabrir el perdido también');

-- Sin "uno por autor": se guardan todos los pares, también varios del mismo autor.
delete from reports;
select pg_temp.public(1, 'lost', 1, 0, (select lost from d));
select pg_temp.done(1, 1);
select pg_temp.public(200 + n, 'sighted', 53, 0, (select lost from d)) from generate_series(1, 2) n;
select pg_temp.done(200 + n, 200 + n) from generate_series(1, 2) n;
select is((select count(*)::int from matches), 2, 'dos avistamientos de un mismo autor: dos pares');

-- 50 mejores: los ids van al revés del score, así que ordenar por id dejaría fuera otro.
delete from reports where id <> pg_temp.r(1);
select pg_temp.public(300 + n, 'sighted', 60, 0, (select lost from d) + (50 - n) * interval '1 hour')
  from generate_series(0, 50) n;
select pg_temp.done(300 + n, 300 + n) from generate_series(0, 50) n;
delete from matches;
select private.create_matches(pg_temp.r(1));
select results_eq($$select count(*)::int, bool_or(other_report_id = pg_temp.r(300)) from matches$$,
  $$values (50, false)$$, 'un aviso guarda sus 50 mejores pares');
select is((select other_report_id from private.match_reports(pg_temp.r(1)) limit 1), pg_temp.r(350), 'primero el de mejor score');
select ok(not exists (select 1 from private.match_reports(pg_temp.r(1)) where other_report_id = pg_temp.r(300)), 'el peor queda fuera');

-- Tope de 5 perdidos por autor al procesar un avistamiento: muchos perdidos falsos no tapan al real.
delete from reports;
select pg_temp.public(400 + n, 'lost', 1, 0, (select lost from d)) from generate_series(1, 8) n;
select pg_temp.done(400 + n, 400 + n) from generate_series(1, 8) n;
select pg_temp.public(420, 'lost', 2, 0, (select lost from d) - interval '10 days');
select pg_temp.done(420, 420);
select pg_temp.public(421, 'sighted', 53, 0, (select lost from d));
select pg_temp.done(421, 421);
select results_eq($$select count(*)::int, bool_or(lost_report_id = pg_temp.r(420)) from matches$$,
  $$values (6, true)$$, 'entran 5 del mismo autor y el del otro dueño, con peor score');

-- storage_cleanup ---------------------------------------------------------------------------------
delete from reports;
delete from storage_deletions;
select pg_temp.public(1, 'lost', 1);
create function pg_temp.obj(bucket text, name text, age interval) returns void language sql as $$
  insert into storage.objects (bucket_id, name, created_at) values (bucket, name, now() - age) $$;
create function pg_temp.row(n int, status process_status, pos int) returns void language sql as $$
  insert into report_photos (report_id, position, storage_path, public_path, embedding, model_version, process_status)
  values (pg_temp.r(1), pos, 'pt-o' || n, case when status = 'done' then 'pt-d' || n end,
    case when status = 'done' then pg_temp.v(1) end, case when status = 'done' then 'm1' end, status) $$;
-- A los 7 días se abandona: cada estado, a cada lado del límite.
select pg_temp.public(n, 'lost', 1) from generate_series(2, 3) n;
insert into report_photos (report_id, position, storage_path, process_status, created_at)
select pg_temp.r(r), pos, 'pt-w' || r || pos, st::process_status, now() - age::interval
from (values (2, 0, 'pending', '7 days 1 minute'), (2, 1, 'failed', '7 days 1 minute'), (2, 2, 'pending', '6 days 23 hours'),
  (2, 3, 'failed', '6 days 23 hours')) v (r, pos, st, age);
insert into report_photos (report_id, position, storage_path, public_path, embedding, model_version, process_status, created_at)
values (pg_temp.r(3), 0, 'pt-w30', 'pt-wpub', pg_temp.v(1), 'm1', 'done', now() - interval '30 days');
select pg_temp.obj('originals', 'pt-w2' || n, '8 days') from generate_series(0, 3) n;
-- originales
select pg_temp.row(1, 'pending', 0), pg_temp.row(2, 'failed', 1), pg_temp.row(3, 'done', 2), pg_temp.row(4, 'rejected', 3);
select pg_temp.obj('originals', 'pt-o' || n, '25 hours') from generate_series(1, 6) n;
select pg_temp.obj('originals', 'pt-o7', '23 hours');
select pg_temp.obj('originals', 'pt-o8', '1 minute'); -- en cola
select pg_temp.obj('originals', 'pt-o9', '1 minute'); -- en cola pero con fila viva (ruta reusada)
insert into report_photos (report_id, position, storage_path) values (pg_temp.r(1), 4, 'pt-o9');
insert into storage_deletions (storage_path) values ('pt-o8'), ('pt-o9'), ('pt-ya-no-esta');
-- derivadas
select pg_temp.obj('photos', 'pt-d3', '2 days'); -- citada por su fila
select pg_temp.obj('photos', 'pt-huerfana', '61 minutes');
select pg_temp.obj('photos', 'pt-recien-subida', '59 minutes');
select pg_temp.obj('photos', 'pt-en-cola', '1 minute');
select pg_temp.obj('photos', 'pt-evidencia', '2 days');
insert into storage_deletions (public_path) values ('pt-en-cola'), ('pt-evidencia');
insert into flags (target_type, target_id, reporter_id, reason) values ('report', pg_temp.r(1), pg_temp.u(2), 'x');
update flags set target_snapshot = '{"photos": ["pt-evidencia"]}';

create temp table listed as select bucket_id, name from storage_cleanup() where name like 'pt-%';
select results_eq($$select storage_path, process_status::text from report_photos where storage_path like 'pt-w%' order by 1$$,
  $$values ('pt-w20', 'rejected'), ('pt-w21', 'rejected'), ('pt-w22', 'pending'), ('pt-w23', 'failed'), ('pt-w30', 'done')$$,
  'pending y failed de más de 7 días pasan a rejected');
select results_eq($$select name from listed where bucket_id = 'originals' order by 1$$,
  array['pt-o3', 'pt-o4', 'pt-o5', 'pt-o6', 'pt-o8', 'pt-w20', 'pt-w21'],
  'originales: done/rejected/sin fila de más de 24 h y los encolados; nunca pending, failed, recientes ni reusados');
select results_eq($$select name from listed where bucket_id = 'photos' order by 1$$,
  array['pt-en-cola', 'pt-huerfana'], 'derivadas: huérfanas de más de 1 h y encoladas; nunca citadas ni evidencia');
select results_eq($$select coalesce(storage_path, public_path) from storage_deletions order by 1$$,
  array['pt-en-cola', 'pt-evidencia', 'pt-o8'], 'la cola conserva solo lo que aún falta borrar');

select * from finish();
rollback;
