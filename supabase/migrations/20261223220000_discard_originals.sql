-- Descartar un aviso a medio subir (docs/plan-app-m2.md). La app sigue sin leer ni borrar originales
-- (docs/plan-storage-v1.md): solo anota en la cola de borrado los suyos que ningún aviso usa, y la
-- limpieza por hora los borra sin esperar a las 24 h.
create function public.discard_originals(paths text[]) returns integer
language sql security definer set search_path = '' as $$
  with queued as (
    insert into public.storage_deletions (storage_path)
    select o.name from storage.objects o
    where o.bucket_id = 'originals' and o.owner_id = (select auth.uid())::text and o.name = any (paths)
      and not exists (select 1 from public.report_photos p where p.storage_path = o.name)
      and not exists (select 1 from public.storage_deletions d where d.storage_path = o.name)
    returning 1)
  select count(*)::integer from queued $$;

revoke all on function public.discard_originals(text[]) from public, anon, authenticated;
grant execute on function public.discard_originals(text[]) to authenticated;
