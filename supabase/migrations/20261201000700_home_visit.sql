-- Welcome home visit: when a home's membership first becomes active, a visit request is
-- created for its manager with a deadline of `home_visit_hours` (default 24) from activation.
insert into app_settings (key, value, description) values
  ('home_visit_hours', '24', 'Hours after membership starts by which the first home visit must happen')
on conflict (key) do nothing;

create function _create_home_visit() returns trigger
language plpgsql security definer set search_path = public as $$
declare id text; hrs int;
begin
  if new.status <> 'active' or (tg_op = 'UPDATE' and old.status = 'active') then return new; end if;
  if exists (select 1 from requests where home_id = new.home_id and category = 'home_visit' and status <> 'cancelled') then
    return new;
  end if;
  hrs := coalesce((setting('home_visit_hours'))::int, 24);
  insert into requests (home_id, residency_id, title, detail, category, source, status, sla_due_at)
  values (new.home_id, new.residency_id, 'Welcome home visit',
          'Your home manager visits to walk through the home, note appliances and set up your home profile.',
          'home_visit', 'manager', 'new', now() + make_interval(hours => hrs))
  returning requests.id into id;
  insert into request_events (request_id, label) values (id, format('Membership active · visit due within %s hours', hrs));
  insert into messages (home_id, residency_id, from_role, body)
  values (new.home_id, new.residency_id, 'manager',
          format('Welcome to TezHelp! Your home manager will visit within %s hours to set up your home profile. We''ll confirm the time shortly.', hrs));
  return new;
end $$;

create trigger subscriptions_home_visit after insert or update of status on subscriptions
  for each row execute function _create_home_visit();

-- manager picks the visit time
create function schedule_visit(p_request text, p_slot_start timestamptz) returns void
language plpgsql security definer set search_path = public as $$
declare r requests;
begin
  select * into r from requests where id = p_request for update;
  perform _require(found, 'not_found');
  perform _require(is_manager_of(r.home_id), 'forbidden');
  perform _require(r.category in ('home_visit', 'audit'), 'not_a_visit');
  perform _require(r.status in ('new', 'vendor_booked'), 'already_done');
  perform _require(p_slot_start > now() - interval '15 minutes', 'slot_in_past');
  update requests set slot_start = p_slot_start, slot_end = p_slot_start + interval '1 hour', status = 'vendor_booked',
         detail = 'Home visit scheduled'
   where id = p_request;
  perform _event(p_request, 'Visit scheduled for ' || to_char(p_slot_start at time zone 'Asia/Kolkata', 'Dy DD Mon, HH12:MI AM'));
  insert into messages (home_id, residency_id, sender, from_role, body)
  values (r.home_id, r.residency_id, auth.uid(), 'manager',
          'Your home visit is booked for ' || to_char(p_slot_start at time zone 'Asia/Kolkata', 'Dy DD Mon, HH12:MI AM') || '. See you then!');
end $$;

create function complete_visit(p_request text) returns void
language plpgsql security definer set search_path = public as $$
declare r requests;
begin
  select * into r from requests where id = p_request for update;
  perform _require(found, 'not_found');
  perform _require(is_manager_of(r.home_id), 'forbidden');
  perform _require(r.category in ('home_visit', 'audit'), 'not_a_visit');
  perform _require(r.status in ('new', 'vendor_booked'), 'already_done');
  update requests set status = 'completed', completed_at = now(), detail = 'Home visit done' where id = p_request;
  perform _event(p_request, 'Visit completed');
end $$;

revoke execute on function _create_home_visit(), schedule_visit(text, timestamptz), complete_visit(text) from public, anon;
grant execute on function schedule_visit(text, timestamptz), complete_visit(text) to authenticated;
