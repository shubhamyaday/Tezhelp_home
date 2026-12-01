-- Chat: photos and voice notes, one-call send, and the family's manager contact.
-- Files live in the private 'chat' bucket at chat/<home_id>/<file>; only people who can see the home can read them.
insert into storage.buckets (id, name, public) values ('chat', 'chat', false) on conflict (id) do nothing;

create policy chat_media_read on storage.objects for select using (
  bucket_id = 'chat' and public.can_see_home(((storage.foldername(name))[1])::uuid)
);
create policy chat_media_write on storage.objects for insert with check (
  bucket_id = 'chat' and (public.is_resident_of(((storage.foldername(name))[1])::uuid)
                          or public.is_manager_of(((storage.foldername(name))[1])::uuid))
);

alter table messages add column if not exists media_kind text check (media_kind in ('image', 'audio'));
alter table messages add column if not exists media_seconds int;

-- One round trip: store the message and, for a family's first message about something new,
-- open a request so the manager sees it in the queue.
create function send_chat(p_home uuid, p_body text default '', p_media text default null,
                          p_kind text default null, p_seconds int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  mid bigint; rid text; me app_role; body text := coalesce(trim(p_body), '');
begin
  perform _require(is_resident_of(p_home) or is_manager_of(p_home), 'forbidden');
  perform _require(body <> '' or p_media is not null, 'empty_message');
  perform _require(p_media is null or (p_kind in ('image', 'audio') and split_part(p_media, '/', 1) = p_home::text), 'bad_media');
  me := case when is_manager_of(p_home) and not is_resident_of(p_home) then 'manager'::app_role else 'family'::app_role end;
  insert into messages (home_id, residency_id, sender, from_role, body, media_path, media_kind, media_seconds)
  values (p_home, my_residency(p_home), auth.uid(), me, left(body, 4000), p_media, p_kind, p_seconds)
  returning id into mid;

  if me = 'family' and not exists (select 1 from requests where home_id = p_home and status = 'new') then
    insert into requests (home_id, residency_id, title, detail, source)
    values (p_home, my_residency(p_home),
            left(coalesce(nullif(body, ''), case p_kind when 'audio' then 'Voice note from family' else 'Photo from family' end), 120),
            body, 'app')
    returning id into rid;
    perform _event(rid, 'Request received in chat');
  end if;
  return jsonb_build_object('id', mid, 'request_id', rid);
end $$;

-- who to call: the home's manager (name + phone), else the support line
insert into app_settings (key, value, description) values
  ('support_phone', '""', 'TezHelp support number shown when a home has no manager yet (e.g. 919876543210)')
on conflict (key) do nothing;

create function home_contact(p_home uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not can_see_home(p_home) then null else coalesce(
    (select jsonb_build_object('name', coalesce(nullif(p.full_name, ''), 'Your home manager'), 'phone', p.phone)
       from homes h join profiles p on p.id = h.manager_id where h.id = p_home),
    jsonb_build_object('name', 'TezHelp support', 'phone', nullif(setting('support_phone') #>> '{}', ''))) end;
$$;

revoke execute on function send_chat(uuid, text, text, text, int), home_contact(uuid) from public, anon;
grant execute on function send_chat(uuid, text, text, text, int), home_contact(uuid) to authenticated;
