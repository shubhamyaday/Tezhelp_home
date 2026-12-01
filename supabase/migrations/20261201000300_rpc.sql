-- RPC endpoints: POST /rest/v1/rpc/<name>. Each one checks who is calling,
-- changes state in one transaction and writes a timeline event.

-- ---------- internal helpers ----------
create function _event(p_request text, p_label text) returns void
language sql security definer set search_path = public as $$
  insert into request_events (request_id, label, actor) values (p_request, p_label, auth.uid());
$$;

create function _require(ok boolean, err text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception '%', err using errcode = 'P0001'; end if;
end $$;

-- ---------- completeness score (0-100), kept fresh by triggers ----------
create function refresh_completeness(h uuid) returns smallint
language plpgsql security definer set search_path = public as $$
declare
  s int := 0;
  res uuid;
begin
  select id into res from residencies where home_id = h and ended_on is null and verified_at is not null order by started_on limit 1;

  -- identity + rooms (15)
  s := s + case when exists (select 1 from homes where id = h and bhk is not null) then 5 else 0 end;
  s := s + case when exists (select 1 from rooms where home_id = h) then 10 else 0 end;
  -- appliances (30): 5 per audited (label photo) asset, 2 per unaudited placeholder
  s := s + least(30, (select coalesce(sum(case when label_photo_path is not null then 5 else 2 end), 0)
                        from assets where home_id = h and retired_on is null)::int);
  -- house systems (20): 5 per kind recorded
  s := s + least(20, (select count(distinct kind) * 5 from house_systems where home_id = h)::int);
  -- residents (10)
  s := s + case when res is not null then 10 else 0 end;
  -- staff, bills, documents (15)
  s := s + case when exists (select 1 from staff where residency_id = res) then 5 else 0 end;
  s := s + case when exists (select 1 from bills where residency_id = res) then 5 else 0 end;
  s := s + case when exists (select 1 from documents where home_id = h) then 5 else 0 end;
  -- rules & preferences (10)
  s := s + case when exists (select 1 from preferences where residency_id = res and (visit_hours <> '' or rules <> '')) then 10 else 0 end;

  update homes set completeness = least(s, 100) where id = h;
  return least(s, 100);
end $$;

create function _completeness_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  rec jsonb := to_jsonb(coalesce(new, old));
  h uuid;
begin
  h := (rec->>'home_id')::uuid;
  if h is null and rec ? 'residency_id' then
    select home_id into h from residencies where id = (rec->>'residency_id')::uuid;
  end if;
  if h is not null then perform refresh_completeness(h); end if;
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['rooms','assets','house_systems','residencies','staff','bills','documents','preferences'] loop
    execute format('create trigger %I after insert or update or delete on %I for each row execute function _completeness_trigger()', t || '_completeness', t);
  end loop;
end $$;

-- ---------- onboarding: find / create / claim a home ----------
-- Reveals only whether a home exists, never its contents.
create function find_home(p_society uuid, p_tower text, p_unit text)
returns table (home_id uuid, has_history boolean)
language sql stable security definer set search_path = public as $$
  select h.id, exists (select 1 from requests r where r.home_id = h.id)
    from homes h
   where h.society_id = p_society and lower(h.tower) = lower(coalesce(p_tower, '')) and lower(h.unit) = lower(p_unit);
$$;

create function create_home(
  p_society uuid, p_tower text, p_unit text,
  p_home_type home_type default 'flat', p_bhk smallint default null, p_floor smallint default null,
  p_kind residency_kind default 'owner', p_adults smallint default 1, p_kids smallint default 0, p_pets text default '',
  p_rooms jsonb default '[]', p_address text default '', p_consent boolean default false
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  h uuid;
  r jsonb;
  i int := 0;
begin
  perform _require(auth.uid() is not null, 'not_signed_in');
  perform _require(p_consent, 'consent_required');
  perform _require(not exists (select 1 from find_home(p_society, p_tower, p_unit)), 'home_exists');

  insert into homes (society_id, tower, unit, address_line, home_type, bhk, floor, manager_id)
  values (p_society, coalesce(p_tower, ''), p_unit, p_address, p_home_type, p_bhk, p_floor,
          (select manager_id from societies where id = p_society))
  returning id into h;

  insert into residencies (home_id, profile_id, kind, adults, kids, pets, verified_at, consent_house_record_at)
  values (h, auth.uid(), p_kind, p_adults, p_kids, coalesce(p_pets, ''), now(), now());

  for r in select * from jsonb_array_elements(p_rooms) loop
    insert into rooms (home_id, kind, name, sort) values (h, (r->>'kind')::room_kind, r->>'name', i);
    i := i + 1;
  end loop;

  perform refresh_completeness(h);
  return h;
end $$;

-- Second (or new) resident of a home that already exists: pending until verified.
create function claim_home(p_home uuid, p_kind residency_kind, p_consent boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare res uuid;
begin
  perform _require(auth.uid() is not null, 'not_signed_in');
  perform _require(p_consent, 'consent_required');
  perform _require(exists (select 1 from homes where id = p_home), 'home_not_found');
  select id into res from residencies where home_id = p_home and profile_id = auth.uid() and ended_on is null;
  if res is null then
    insert into residencies (home_id, profile_id, kind, consent_house_record_at)
    values (p_home, auth.uid(), p_kind, now()) returning id into res;
  end if;
  return res;
end $$;

-- Manager (or an existing verified owner) approves a claim.
create function verify_residency(p_residency uuid) returns void
language plpgsql security definer set search_path = public as $$
declare h uuid;
begin
  select home_id into h from residencies where id = p_residency;
  perform _require(h is not null, 'residency_not_found');
  perform _require(is_manager_of(h) or exists (
    select 1 from residencies where home_id = h and profile_id = auth.uid() and ended_on is null
       and verified_at is not null and kind in ('owner', 'nri_owner')), 'forbidden');
  update residencies set verified_at = now() where id = p_residency;
end $$;

-- "What's in your home?" checklist: placeholder assets, completed on the audit.
create function add_household_items(p_home uuid, p_items jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  it jsonb;
  n int := 0;
  k int;
begin
  perform _require(can_see_home(p_home), 'forbidden');
  for it in select * from jsonb_array_elements(p_items) loop
    for k in 1..greatest(1, least(coalesce((it->>'count')::int, 1), 10)) loop
      insert into assets (home_id, category, created_by) values (p_home, it->>'category', auth.uid());
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;

create function book_audit(p_home uuid, p_slot_start timestamptz) returns text
language plpgsql security definer set search_path = public as $$
declare id text;
begin
  perform _require(is_resident_of(p_home) or is_manager_of(p_home), 'forbidden');
  insert into requests (home_id, residency_id, title, detail, category, source, status, slot_start, slot_end, sla_due_at)
  values (p_home, my_residency(p_home), 'Home audit', 'Free 60-minute home profile audit', 'audit', 'app', 'vendor_booked',
          p_slot_start, p_slot_start + interval '1 hour', p_slot_start)
  returning requests.id into id;
  perform _event(id, 'Audit booked');
  return id;
end $$;

-- ---------- requests ----------
create function create_request(p_home uuid, p_title text, p_detail text default '', p_asset uuid default null,
                               p_source request_source default 'app') returns text
language plpgsql security definer set search_path = public as $$
declare id text;
begin
  perform _require(is_resident_of(p_home) or is_manager_of(p_home), 'forbidden');
  perform _require(length(trim(p_title)) > 0, 'title_required');
  insert into requests (home_id, residency_id, asset_id, room_id, title, detail, source)
  values (p_home, my_residency(p_home), p_asset, (select room_id from assets where assets.id = p_asset),
          left(trim(p_title), 120), coalesce(p_detail, ''), p_source)
  returning requests.id into id;
  perform _event(id, 'Request received');
  return id;
end $$;

create function send_message(p_home uuid, p_body text, p_media text default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  mid bigint;
  role app_role;
begin
  perform _require(is_resident_of(p_home) or is_manager_of(p_home), 'forbidden');
  role := case when is_manager_of(p_home) and not is_resident_of(p_home) then 'manager'::app_role else 'family'::app_role end;
  insert into messages (home_id, residency_id, sender, from_role, body, media_path)
  values (p_home, my_residency(p_home), auth.uid(), role, p_body, p_media)
  returning id into mid;
  return mid;
end $$;

-- Manager proposes vendor + slot + estimate; family approves in chat or app.
create function propose_fix(p_request text, p_vendor uuid, p_slot_start timestamptz, p_slot_end timestamptz,
                            p_estimate integer, p_message text) returns void
language plpgsql security definer set search_path = public as $$
declare h uuid;
begin
  select home_id into h from requests where id = p_request;
  perform _require(is_manager_of(h), 'forbidden');
  perform _require(p_estimate > 0, 'estimate_required');
  update requests set vendor_id = p_vendor, slot_start = p_slot_start, slot_end = p_slot_end, estimate = p_estimate,
         status = 'awaiting_approval', ai_draft = p_message
   where id = p_request and status in ('new', 'awaiting_approval');
  perform _require(found, 'invalid_state');
  insert into messages (home_id, sender, from_role, body, proposal_request_id)
  values (h, auth.uid(), 'manager', p_message, p_request);
  perform _event(p_request, 'Fix proposed');
end $$;

create function approve_request(p_request text) returns void
language plpgsql security definer set search_path = public as $$
declare
  r requests;
  lim integer;
begin
  select * into r from requests where id = p_request for update;
  perform _require(r.id is not null, 'not_found');
  perform _require(is_resident_of(r.home_id), 'forbidden');
  perform _require(r.status = 'awaiting_approval', 'invalid_state');
  select approve_limit into lim from residencies where id = my_residency(r.home_id);
  perform _require(lim is null or r.estimate <= lim, 'over_approval_limit');

  update requests set status = 'vendor_booked', approved_by = auth.uid(), approved_at = now(), job_step = 'offered'
   where id = p_request;
  insert into job_offers (request_id, vendor_id, payout) values (p_request, r.vendor_id, round(r.estimate * 0.85));
  insert into messages (home_id, residency_id, sender, from_role, body)
  values (r.home_id, my_residency(r.home_id), auth.uid(), 'family', 'Approved');
  perform _event(p_request, 'Approved');
end $$;

create function cancel_request(p_request text) returns void
language plpgsql security definer set search_path = public as $$
declare h uuid;
begin
  select home_id into h from requests where id = p_request;
  perform _require(is_resident_of(h) or is_manager_of(h), 'forbidden');
  update requests set status = 'cancelled' where id = p_request and status in ('new', 'awaiting_approval', 'vendor_booked')
     and coalesce(job_step, 'offered') in ('offered', 'accepted');
  perform _require(found, 'invalid_state');
  update job_offers set status = 'expired' where request_id = p_request and status = 'offered';
  perform _event(p_request, 'Cancelled');
end $$;

create function rate_request(p_request text, p_rating smallint, p_comment text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r requests;
begin
  select * into r from requests where id = p_request;
  perform _require(is_resident_of(r.home_id), 'forbidden');
  perform _require(r.status = 'completed', 'invalid_state');
  update requests set rating = p_rating, rating_comment = p_comment where id = p_request;
  update vendors v set rating = sub.avg_rating
    from (select round(avg(rating)::numeric, 1) as avg_rating from requests where vendor_id = r.vendor_id and rating is not null) sub
   where v.id = r.vendor_id;
end $$;

-- ---------- vendor job flow ----------
create function respond_job_offer(p_offer uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare o job_offers;
begin
  select * into o from job_offers where id = p_offer for update;
  perform _require(o.vendor_id = my_vendor_id(), 'forbidden');
  perform _require(o.status = 'offered' and o.expires_at > now(), 'offer_expired');
  if p_accept then
    update job_offers set status = 'accepted' where id = p_offer;
    update requests set job_step = 'accepted' where id = o.request_id;
    perform _event(o.request_id, 'Vendor accepted');
  else
    update job_offers set status = 'declined' where id = p_offer;
    update requests set vendor_id = null, job_step = null, status = 'new' where id = o.request_id;
    perform _event(o.request_id, 'Vendor declined, back to manager');
  end if;
end $$;

create function advance_job(p_request text) returns job_step
language plpgsql security definer set search_path = public as $$
declare
  r requests;
  nxt job_step;
begin
  select * into r from requests where id = p_request for update;
  perform _require(r.vendor_id = my_vendor_id(), 'forbidden');
  nxt := case r.job_step when 'accepted' then 'on_the_way'::job_step when 'on_the_way' then 'working'::job_step end;
  perform _require(nxt is not null, 'invalid_state');
  update requests set job_step = nxt, status = 'in_progress' where id = p_request;
  perform _event(p_request, case nxt when 'on_the_way' then 'Vendor on the way' else 'Vendor arrived, work started' end);
  return nxt;
end $$;

-- lines: [{"label":"AC service","amount":549}, ...]
create function submit_job(p_request text, p_lines jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare
  r requests;
  total integer;
  pay integer;
  l jsonb;
begin
  select * into r from requests where id = p_request for update;
  perform _require(r.vendor_id = my_vendor_id(), 'forbidden');
  perform _require(r.job_step = 'working', 'invalid_state');
  perform _require(exists (select 1 from proof_photos where request_id = p_request and kind = 'before')
               and exists (select 1 from proof_photos where request_id = p_request and kind = 'after'), 'proof_photos_required');
  perform _require(jsonb_array_length(p_lines) > 0, 'bill_required');

  for l in select * from jsonb_array_elements(p_lines) loop
    insert into bill_lines (request_id, label, amount) values (p_request, l->>'label', (l->>'amount')::int);
  end loop;
  select sum(amount) into total from bill_lines where request_id = p_request;
  -- anything over the approved estimate needs the manager to confirm with the family
  perform _require(total <= greatest(r.estimate, 0) * 1.2, 'bill_exceeds_estimate');

  update requests set job_step = 'submitted', status = 'completed', completed_at = now() where id = p_request;
  insert into wallet_ledger (home_id, amount, reason, request_id) values (r.home_id, -total, 'Job ' || p_request, p_request);
  select payout into pay from job_offers where request_id = p_request and status = 'accepted';
  insert into payouts (vendor_id, request_id, amount) values (r.vendor_id, p_request, coalesce(pay, round(total * 0.85)));

  -- the house remembers: service date, plan, history
  if r.asset_id is not null then
    update assets set last_service_on = current_date where id = r.asset_id;
  end if;
  update maintenance_tasks set status = 'done' where request_id = p_request;
  insert into messages (home_id, from_role, body, proposal_request_id)
  values (r.home_id, 'manager', 'Done. Photos and bill are in the app. ₹' || total || ' paid from your wallet.', p_request);
  perform _event(p_request, 'Completed, photos + bill added');
  return total;
end $$;

-- ---------- move-out: archive the people layer, keep the house ----------
create function move_out(p_residency uuid) returns void
language plpgsql security definer set search_path = public as $$
declare x residencies;
begin
  select * into x from residencies where id = p_residency;
  perform _require(x.id is not null, 'not_found');
  perform _require(x.profile_id = auth.uid() or is_manager_of(x.home_id), 'forbidden');
  update residencies set ended_on = current_date where id = p_residency and ended_on is null;
  update staff set active = false where residency_id = p_residency;
  -- de-identify work history: the job stays with the house, not the person who asked
  update requests set residency_id = null where residency_id = p_residency;
  update messages set residency_id = null where residency_id = p_residency;
  update subscriptions set status = 'cancelled' where residency_id = p_residency and status in ('created', 'active');
end $$;

-- ---------- scheduled (service role only) ----------
-- Turns maintenance tasks due within 7 days into requests for the manager's queue.
create function generate_due_requests() returns integer
language plpgsql security definer set search_path = public as $$
declare
  t maintenance_tasks;
  rid text;
  n int := 0;
begin
  for t in select * from maintenance_tasks where status = 'pending' and due_on <= current_date + 7 loop
    insert into requests (home_id, asset_id, room_id, title, detail, source, sla_due_at)
    values (t.home_id, t.asset_id, (select room_id from assets where id = t.asset_id), t.title,
            case when t.due_on < current_date then 'Overdue since ' || to_char(t.due_on, 'DD Mon') else 'Due ' || to_char(t.due_on, 'DD Mon') end,
            'calendar', now() + interval '24 hours')
    returning id into rid;
    update maintenance_tasks set status = 'requested', request_id = rid where id = t.id;
    insert into request_events (request_id, label) values (rid, 'Created from maintenance calendar');
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------- read models ----------
create view request_queue with (security_invoker = true) as
  select r.*, h.unit, h.tower, h.society_id,
         (r.status not in ('completed', 'cancelled') and r.sla_due_at < now() + interval '1 hour') as sla_at_risk
    from requests r join homes h on h.id = r.home_id;

create view home_vendors with (security_invoker = true) as
  select r.home_id, v.id as vendor_id, v.name, v.rating, count(*) as jobs, max(r.completed_at) as last_job
    from requests r join vendors v on v.id = r.vendor_id
   where r.status = 'completed'
   group by r.home_id, v.id, v.name, v.rating;

-- ---------- grants ----------
revoke execute on all functions in schema public from public, anon;
grant execute on function
  find_home, create_home, claim_home, verify_residency, add_household_items, book_audit,
  create_request, send_message, propose_fix, approve_request, cancel_request, rate_request,
  respond_job_offer, advance_job, submit_job, move_out, refresh_completeness,
  my_role, is_admin, is_manager_of, my_residency, is_resident_of, can_see_home, my_vendor_id, can_see_residency
to authenticated;
grant execute on function generate_due_requests to service_role;
