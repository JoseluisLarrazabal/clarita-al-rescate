#!/usr/bin/env bash
# Concurrencia del pipeline con dos conexiones reales contra la base LOCAL (pgTAP solo tiene una):
#  1. un perdido y un avistamiento que terminan a la vez no pierden la coincidencia;
#  2. dos reclamos a la vez no toman la misma foto ni se esperan.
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

# $1 corre en una transacción que queda abierta 3 s; $2 arranca cuando la primera ya hizo su trabajo.
race() {
  sql -c "set application_name = 'cc-first'" -c "begin; $1 select pg_sleep(3); commit;" >/dev/null &
  local first=$!
  for _ in $(seq 100); do
    [ "$(sql -c "select count(*) from pg_stat_activity where application_name = 'cc-first' and wait_event = 'PgSleep'")" = 1 ] && break
    sleep 0.1
  done
  second=$(sql -c "$2")
  wait "$first"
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
for _ in $(seq 100); do
  [ "$(sql -c "select count(*) from pg_stat_activity where application_name = 'cc-first' and wait_event = 'PgSleep'")" = 1 ] && break
  sleep 0.1
done
second=$(sql -c "select id from public.claim_photos(1)")
elapsed=$(($(date +%s) - start))
wait $pid
first=$(cat "$first_claim")
rm -f "$first_claim"
[ -n "$first" ] && [ -n "$second" ] && [ "$first" != "$second" ] && distinct=si || distinct=no
check 'dos reclamos a la vez: fotos distintas' "$distinct" si
[ "$elapsed" -lt 3 ] && waited=no || waited=si
check 'el segundo reclamo no espera al primero (skip locked)' "$waited" no
