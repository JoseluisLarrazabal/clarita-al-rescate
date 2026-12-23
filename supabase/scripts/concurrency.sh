#!/usr/bin/env bash
# Concurrencia del pipeline con dos conexiones reales contra la base LOCAL (pgTAP solo tiene una):
#  1. un perdido y un avistamiento que terminan a la vez no pierden la coincidencia;
#  2. dos reclamos a la vez no toman la misma foto ni se esperan;
#  3. reabrir un aviso mientras se completa otro no pierde la coincidencia ni traba la base;
#  4. borrar avisos mientras se completa una foto no da error ni deadlock;
#  5. publicar dos veces a la vez con el mismo client_ref da un solo aviso y gasta un solo cupo.
# Deja una fila en storage.objects (borrarla exige saltar la protección de Storage); db:reset la quita.
# Deja la base como la encontró. Uso: bash supabase/scripts/concurrency.sh
set -euo pipefail
export PGPASSWORD=postgres
sql() { psql -h 127.0.0.1 -p 55322 -U postgres -d postgres -X -qAt -v ON_ERROR_STOP=1 "$@"; }

u1=b9000000-0000-4000-8000-000000000001 u2=b9000000-0000-4000-8000-000000000002
lost=c9000000-0000-4000-8000-000000000001 seen=c9000000-0000-4000-8000-000000000002
p1=e9000000-0000-4000-8000-000000000001 p2=e9000000-0000-4000-8000-000000000002
p3=e9000000-0000-4000-8000-000000000003
vec="(select ('[1' || repeat(',0', 383) || ']')::extensions.vector)"
complete() { echo "select public.complete_photo('$1', 'cc-pub-$1', null, $vec, 'm1');"; }

cleanup() {
  sql -c "delete from auth.users where id in ('$u1', '$u2');
    delete from public.storage_deletions where storage_path like 'cc-%';"
}
trap cleanup EXIT
cleanup

setup() {
  cleanup
  sql <<SQL
insert into auth.users (id, instance_id, aud, role, email)
select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', id || '@example.com'
from unnest(array['$u1', '$u2']::uuid[]) id;
insert into public.reports (id, author_id, kind, location, seen_at) values
  ('$lost', '$u1', 'lost', extensions.st_makepoint(-66.157, -17.3938)::extensions.geography, now() - interval '1 day'),
  ('$seen', '$u2', 'sighted', extensions.st_makepoint(-66.157, -17.3938)::extensions.geography, now());
alter table public.reports disable trigger reports_before_write;
update public.reports set public_after = now() - interval '1 hour' where id in ('$lost', '$seen');
alter table public.reports enable trigger reports_before_write;
insert into public.report_photos (id, report_id, position, storage_path) values
  ('$p1', '$lost', 0, 'cc-1'), ('$p2', '$seen', 0, 'cc-2'), ('$p3', '$seen', 1, 'cc-3');
SQL
}

# Espera a que la conexión con ese application_name esté en ese estado.
waiting() {
  for _ in $(seq 100); do
    [ "$(sql -c "select count(*) from pg_stat_activity where application_name = '$1' and wait_event = '$2'")" = 1 ] && return
    sleep 0.1
  done
  echo "not ok - $1 nunca llegó a $2"
  exit 1
}

# $1 corre en una transacción que queda abierta 3 s; $2 arranca cuando la primera ya hizo su trabajo.
# Deja en second la salida de $2, en elapsed sus segundos y en failed cuántas de las dos dieron error.
race() {
  sql -c "set application_name = 'cc-first'" -c "begin; $1 select pg_sleep(3); commit;" >/dev/null &
  local first=$! start
  waiting cc-first PgSleep
  failed=0
  start=$(date +%s)
  second=$(sql -c "$2") || failed=$((failed + 1))
  elapsed=$(($(date +%s) - start))
  wait "$first" || failed=$((failed + 1))
}

check() { [ "$2" = "$3" ] && echo "ok - $1" || { echo "not ok - $1: tiene '$2', quiere '$3'"; exit 1; }; }
matches() { sql -c "select count(*) from public.matches where lost_report_id = '$lost'"; }

setup
race "$(complete $p1)" "$(complete $p2)"
check 'perdido y avistamiento a la vez: la coincidencia no se pierde' "$(matches)" 1

setup
sql -c "$(complete $p1)" >/dev/null
race "$(complete $p2)" "$(complete $p3)"
check 'dos fotos del mismo aviso a la vez: una sola coincidencia, sin error' "$(matches) $second" '1 t'

setup
sql -c "update public.report_photos set next_attempt_at = now() - interval '1 year' where storage_path like 'cc-%'"
first_claim=$(mktemp)
start=$(date +%s)
sql -c "set application_name = 'cc-first'" -c "begin" -c "\\o $first_claim" -c "select id from public.claim_photos(1)" \
  -c "\\o" -c "select pg_sleep(3)" -c "commit" >/dev/null &
pid=$!
waiting cc-first PgSleep
second=$(sql -c "select id from public.claim_photos(1)")
elapsed=$(($(date +%s) - start))
wait $pid
first=$(cat "$first_claim")
rm -f "$first_claim"
[ -n "$first" ] && [ -n "$second" ] && [ "$first" != "$second" ] && distinct=si || distinct=no
check 'dos reclamos a la vez: fotos distintas' "$distinct" si
[ "$elapsed" -lt 3 ] && waited=no || waited=si
check 'el segundo reclamo no espera al primero (skip locked)' "$waited" no

status() { echo "update public.reports set status = '$2' where id = '$1';"; }

setup
sql -c "$(status $seen closed)" -c "$(complete $p2)" >/dev/null
race "$(complete $p1)" "$(status $seen active)"
check 'reabrir mientras se completa el otro: la coincidencia no se pierde' "$(matches)" 1

# Una transacción que reabre dos avisos, con otra que reabre el segundo en el medio.
setup
sql -c "$(status $seen closed) $(status $lost closed)"
race "$(status $seen active) select pg_sleep(3); $(status $lost active)" "$(status $lost active)"
check 'reapertura de dos avisos a la vez: sin deadlock' "$failed" 0

setup
sql -c "$(complete $p2)" >/dev/null
race "delete from public.reports where id = '$seen';" "$(complete $p1)"
[ "$elapsed" -lt 2 ] && waited=no || waited=si
check 'borrar el candidato a la vez: completa sin error ni espera' "$failed $second $waited $(matches)" '0 t no 0'

# complete_photo retiene su aviso (for key share) antes de hacer cola: un borrado lo espera.
setup
sql -c "set application_name = 'cc-first'" \
  -c "begin; select pg_advisory_xact_lock(hashtextextended('clarita/complete_photo', 0)); select pg_sleep(3); commit;" >/dev/null &
first=$!
waiting cc-first PgSleep
sql -c "set application_name = 'cc-second'" -c "$(complete $p1)" >/dev/null &
pid=$!
waiting cc-second advisory
sql -c "set lock_timeout = '500ms'" -c "delete from public.reports where id = '$lost'" 2>/dev/null && deleted=si || deleted=no
wait $first $pid
check 'borrar el aviso de una foto que se está completando espera' "$deleted" no

# La cuenta u1 tiene 9 cupos usados: sin esperar al primero, el segundo daría "too many reports".
setup
sql -c "insert into storage.objects (bucket_id, name, owner_id) values ('originals', 'cc-original', '$u1') on conflict do nothing;
  delete from public.storage_deletions where storage_path = 'cc-original';
  insert into private.report_quota values ('$u1', array_fill(now(), array[9]))
  on conflict (user_id) do update set recent = excluded.recent"
publish="set local role authenticated;
  set local request.jwt.claims = '{\"sub\": \"$u1\", \"role\": \"authenticated\", \"is_anonymous\": false}';
  select public.publish_report('d9000000-0000-4000-8000-000000000001', 'lost', -17.39, -66.15, now(), '{cc-original}')"
race "$publish;" "begin; $publish; commit;"
check 'mismo client_ref a la vez: sin error' "$failed" 0
check 'mismo client_ref a la vez: un aviso, una foto y un cupo' "$(sql -c "select
  (select count(*) from public.reports where client_ref = 'd9000000-0000-4000-8000-000000000001'),
  (select count(*) from public.report_photos where storage_path = 'cc-original'),
  (select cardinality(recent) from private.report_quota where user_id = '$u1')")" '1|1|10'
check 'mismo client_ref a la vez: el segundo devuelve el id del primero' "$second" \
  "$(sql -c "select id from public.reports where client_ref = 'd9000000-0000-4000-8000-000000000001'")"
