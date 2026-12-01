-- Private storage buckets. Paths: <bucket>/<home_id or request_id>/<file>
insert into storage.buckets (id, name, public) values
  ('labels', 'labels', false),     -- appliance label photos (house layer)
  ('rooms', 'rooms', false),       -- room photos (house layer)
  ('proof', 'proof', false),       -- vendor before/after photos, folder = request id
  ('documents', 'documents', false)
on conflict (id) do nothing;

create policy house_media_read on storage.objects for select using (
  bucket_id in ('labels', 'rooms', 'documents') and public.can_see_home(((storage.foldername(name))[1])::uuid)
);
create policy house_media_write on storage.objects for insert with check (
  bucket_id in ('labels', 'rooms') and public.is_manager_of(((storage.foldername(name))[1])::uuid)
);
create policy documents_write on storage.objects for insert with check (
  bucket_id = 'documents' and public.can_see_home(((storage.foldername(name))[1])::uuid)
);
create policy proof_read on storage.objects for select using (
  bucket_id = 'proof' and exists (
    select 1 from public.requests r
     where r.id = (storage.foldername(name))[1]
       and (public.can_see_home(r.home_id) or r.vendor_id = public.my_vendor_id()))
);
create policy proof_write on storage.objects for insert with check (
  bucket_id = 'proof' and exists (
    select 1 from public.requests r
     where r.id = (storage.foldername(name))[1] and r.vendor_id = public.my_vendor_id() and r.status = 'in_progress')
);

-- Realtime: apps subscribe to these tables (RLS still applies).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.requests, public.messages, public.job_offers, public.maintenance_tasks;
  end if;
end $$;
