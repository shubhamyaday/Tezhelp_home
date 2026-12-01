-- Admin control system: platform settings, audit log, account suspension and
-- admin-only endpoints. Every admin_* function checks is_admin() and writes an audit entry.

-- ---------- platform settings (read by apps and endpoints, changed only by admins) ----------
create table app_settings (
  key         text primary key,
  value       jsonb not null,
  description text not null default '',
  updated_by  uuid references profiles,
  updated_at  timestamptz not null default now()
);
insert into app_settings (key, value, description) values
  ('signups_open',          'true',  'New families can create homes'),
  ('whatsapp_auto_request', 'true',  'WhatsApp messages create requests automatically'),
  ('ai_auto_triage',        'true',  'Run AI triage on new requests automatically'),
  ('auto_payouts',          'true',  'Scheduler sends vendor payouts via RazorpayX'),
  ('platform_fee_pct',      '15',    'TezHelp share of each job, in %; vendor gets the rest'),
  ('bill_cap_pct',          '20',    'How far a vendor bill may exceed the approved estimate, in %'),
  ('offer_expiry_minutes',  '15',    'Minutes a vendor has to accept a job offer'),
  ('sla_hours',             '{"emergency":1,"today":4,"this_week":48,"routine":72}', 'Hours to propose a fix, by urgency'),
  ('banner',                '""',    'Message shown at the top of every app (empty = none)');
alter table app_settings enable row level security;
create policy settings_read on app_settings for select using (auth.uid() is not null);

create function setting(k text) returns jsonb language sql stable security definer set search_path = public as $$
  select value from app_settings where key = k;
$$;
create function setting_num(k text, fallback numeric) returns numeric language sql stable security definer set search_path = public as $$
  select coalesce((select (value #>> '{}')::numeric from app_settings where key = k), fallback);
$$;

-- ---------- audit log ----------
create table admin_audit_log (
  id           bigint generated always as identity primary key,
  actor        uuid references profiles on delete set null,
  action       text not null,
  target_type  text not null,
  target_id    text,
  details      jsonb not null default '{}',
  at           timestamptz not null default now()
);
create index on admin_audit_log (at desc);
alter table admin_audit_log enable row level security;
create policy audit_admin_read on admin_audit_log for select using (is_admin());

create function _audit(p_action text, p_type text, p_id text, p_details jsonb default '{}') returns void
language sql security definer set search_path = public as $$
  insert into admin_audit_log (actor, action, target_type, target_id, details) values (auth.uid(), p_action, p_type, p_id, p_details);
$$;

-- ---------- suspension: a suspended account loses all access ----------
alter table profiles add column suspended_at timestamptz;

create function i_am_active() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and suspended_at is null);
$$;

create or replace function is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select i_am_active() and my_role() = 'admin';
$$;
create or replace function is_manager_of(h uuid) returns boolean language sql stable security definer set search_path = public as $$
  select is_admin() or (i_am_active() and exists (select 1 from homes where id = h and manager_id = auth.uid()));
$$;
create or replace function my_residency(h uuid) returns uuid language sql stable security definer set search_path = public as $$
  select id from residencies
   where home_id = h and profile_id = auth.uid() and ended_on is null and verified_at is not null and i_am_active()
   limit 1;
$$;
create or replace function my_vendor_id() returns uuid language sql stable security definer set search_path = public as $$
  select v.id from vendors v where v.profile_id = auth.uid() and v.active and i_am_active();
$$;

-- admins can see every society and vendor row (already readable) plus all residencies' profiles
create policy profiles_admin_read on profiles for select using (is_admin());

-- ---------- endpoints now governed by settings ----------
create or replace function approve_request(p_request text) returns void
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
  insert into job_offers (request_id, vendor_id, payout, expires_at) values (p_request, r.vendor_id, round(r.estimate * (1 - setting_num('platform_fee_pct', 15) / 100.0)),
          now() + make_interval(mins => setting_num('offer_expiry_minutes', 15)::int));
  insert into messages (home_id, residency_id, sender, from_role, body)
  values (r.home_id, my_residency(r.home_id), auth.uid(), 'family', 'Approved');
  perform _event(p_request, 'Approved');
end $$;

create or replace function create_home(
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
  perform _require(coalesce((setting('signups_open'))::boolean, true), 'signups_closed');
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

create or replace function submit_job(p_request text, p_lines jsonb) returns integer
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
  perform _require(total <= greatest(r.estimate, 0) * (1 + setting_num('bill_cap_pct', 20) / 100.0), 'bill_exceeds_estimate');

  update requests set job_step = 'submitted', status = 'completed', completed_at = now() where id = p_request;
  insert into wallet_ledger (home_id, amount, reason, request_id) values (r.home_id, -total, 'Job ' || p_request, p_request);
  select payout into pay from job_offers where request_id = p_request and status = 'accepted';
  insert into payouts (vendor_id, request_id, amount) values (r.vendor_id, p_request, coalesce(pay, round(total * (1 - setting_num('platform_fee_pct', 15) / 100.0))));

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

-- ---------- admin endpoints ----------
create function _require_admin() returns void language plpgsql security definer set search_path = public as $$
begin
  perform _require(is_admin(), 'admin_only');
end $$;

create function admin_set_role(p_user uuid, p_role app_role) returns void
language plpgsql security definer set search_path = public as $$
declare old app_role;
begin
  perform _require_admin();
  perform _require(p_user <> auth.uid() or p_role = 'admin', 'cannot_demote_self');
  select role into old from profiles where id = p_user;
  perform _require(old is not null, 'not_found');
  update profiles set role = p_role where id = p_user;
  perform _audit('set_role', 'user', p_user::text, jsonb_build_object('from', old, 'to', p_role));
end $$;

create function admin_set_suspended(p_user uuid, p_suspended boolean, p_reason text default '') returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _require_admin();
  perform _require(p_user <> auth.uid(), 'cannot_suspend_self');
  update profiles set suspended_at = case when p_suspended then now() else null end where id = p_user;
  perform _require(found, 'not_found');
  perform _audit(case when p_suspended then 'suspend' else 'unsuspend' end, 'user', p_user::text, jsonb_build_object('reason', p_reason));
end $$;

create function admin_update_profile(p_user uuid, p_full_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _require_admin();
  update profiles set full_name = p_full_name where id = p_user;
  perform _require(found, 'not_found');
  perform _audit('rename_user', 'user', p_user::text, jsonb_build_object('full_name', p_full_name));
end $$;

create function admin_save_society(p_id uuid, p_name text, p_locality text, p_city text, p_pin text, p_manager uuid, p_notes text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare sid uuid := p_id;
begin
  perform _require_admin();
  perform _require(length(trim(p_name)) > 0 and length(trim(p_city)) > 0, 'name_and_city_required');
  perform _require(p_manager is null or exists (select 1 from profiles where id = p_manager and role in ('manager', 'admin')), 'not_a_manager');
  if sid is null then
    insert into societies (name, locality, city, pin_code, manager_id, notes)
    values (trim(p_name), coalesce(p_locality, ''), trim(p_city), p_pin, p_manager, coalesce(p_notes, '')) returning id into sid;
    perform _audit('create_society', 'society', sid::text, jsonb_build_object('name', p_name));
  else
    update societies set name = trim(p_name), locality = coalesce(p_locality, ''), city = trim(p_city), pin_code = p_pin,
           manager_id = p_manager, notes = coalesce(p_notes, notes)
     where id = sid;
    perform _require(found, 'not_found');
    perform _audit('update_society', 'society', sid::text, jsonb_build_object('name', p_name, 'manager', p_manager));
  end if;
  return sid;
end $$;

-- Moves one home (or, with p_home null, every home of a society) to a manager.
create function admin_assign_manager(p_home uuid, p_manager uuid, p_society uuid default null) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform _require_admin();
  perform _require(exists (select 1 from profiles where id = p_manager and role in ('manager', 'admin') and suspended_at is null), 'not_a_manager');
  update homes set manager_id = p_manager where (p_home is not null and id = p_home) or (p_home is null and society_id = p_society);
  get diagnostics n = row_count;
  perform _audit('assign_manager', coalesce(case when p_home is null then 'society' end, 'home'), coalesce(p_home, p_society)::text, jsonb_build_object('manager', p_manager, 'homes', n));
  return n;
end $$;

create function admin_reject_residency(p_residency uuid, p_reason text default '') returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _require_admin();
  update residencies set ended_on = current_date where id = p_residency and verified_at is null and ended_on is null;
  perform _require(found, 'invalid_state');
  perform _audit('reject_claim', 'residency', p_residency::text, jsonb_build_object('reason', p_reason));
end $$;

create function admin_verify_residency(p_residency uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _require_admin();
  update residencies set verified_at = now() where id = p_residency and verified_at is null and ended_on is null;
  perform _require(found, 'invalid_state');
  perform _audit('verify_claim', 'residency', p_residency::text);
end $$;

create function admin_save_vendor(p_id uuid, p_name text, p_person text, p_phone text, p_trades text[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare vid uuid := p_id;
begin
  perform _require_admin();
  perform _require(length(trim(p_name)) > 0, 'name_required');
  if vid is null then
    insert into vendors (name, person_name, phone, trades) values (trim(p_name), coalesce(p_person, ''), p_phone, coalesce(p_trades, '{}')) returning id into vid;
    perform _audit('create_vendor', 'vendor', vid::text, jsonb_build_object('name', p_name));
  else
    update vendors set name = trim(p_name), person_name = coalesce(p_person, ''), phone = p_phone, trades = coalesce(p_trades, '{}') where id = vid;
    perform _require(found, 'not_found');
    perform _audit('update_vendor', 'vendor', vid::text, jsonb_build_object('name', p_name));
  end if;
  -- link the vendor login if someone with that phone has signed in
  update vendors v set profile_id = p.id from profiles p
   where v.id = vid and v.profile_id is null and p_phone is not null and p.phone = regexp_replace(p_phone, '\D', '', 'g');
  update profiles set role = 'vendor' where id = (select profile_id from vendors where id = vid) and role = 'family';
  return vid;
end $$;

create function admin_set_vendor_status(p_vendor uuid, p_active boolean default null, p_kyc boolean default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _require_admin();
  update vendors set active = coalesce(p_active, active),
         kyc_verified_at = case when p_kyc is null then kyc_verified_at when p_kyc then coalesce(kyc_verified_at, now()) else null end
   where id = p_vendor;
  perform _require(found, 'not_found');
  perform _audit('vendor_status', 'vendor', p_vendor::text, jsonb_build_object('active', p_active, 'kyc', p_kyc));
end $$;

create function admin_reassign_vendor(p_request text, p_vendor uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r requests; fee numeric := setting_num('platform_fee_pct', 15);
begin
  perform _require_admin();
  select * into r from requests where id = p_request for update;
  perform _require(r.id is not null, 'not_found');
  perform _require(r.status in ('new', 'awaiting_approval', 'vendor_booked') and coalesce(r.job_step, 'offered') in ('offered', 'accepted'), 'invalid_state');
  perform _require(exists (select 1 from vendors where id = p_vendor and active), 'vendor_inactive');
  update job_offers set status = 'expired' where request_id = p_request and status in ('offered', 'accepted');
  update requests set vendor_id = p_vendor, job_step = case when status = 'vendor_booked' then 'offered'::job_step else job_step end where id = p_request;
  if r.status = 'vendor_booked' then
    insert into job_offers (request_id, vendor_id, payout) values (p_request, p_vendor, round(coalesce(r.estimate, 0) * (1 - fee / 100.0)));
  end if;
  perform _event(p_request, 'Vendor reassigned by TezHelp');
  perform _audit('reassign_vendor', 'request', p_request, jsonb_build_object('from', r.vendor_id, 'to', p_vendor));
end $$;

create function admin_cancel_request(p_request text, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _require_admin();
  update requests set status = 'cancelled' where id = p_request and status <> 'completed' and status <> 'cancelled';
  perform _require(found, 'invalid_state');
  update job_offers set status = 'expired' where request_id = p_request and status = 'offered';
  perform _event(p_request, 'Cancelled by TezHelp: ' || coalesce(p_reason, ''));
  perform _audit('cancel_request', 'request', p_request, jsonb_build_object('reason', p_reason));
end $$;

-- Credits (+) or debits (-) a home's wallet, e.g. a goodwill refund.
create function admin_wallet_adjust(p_home uuid, p_amount integer, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _require_admin();
  perform _require(p_amount <> 0 and abs(p_amount) <= 100000, 'amount_out_of_range');
  perform _require(length(trim(coalesce(p_reason, ''))) > 2, 'reason_required');
  insert into wallet_ledger (home_id, amount, reason) values (p_home, p_amount, 'Adjustment: ' || trim(p_reason));
  perform _audit('wallet_adjust', 'home', p_home::text, jsonb_build_object('amount', p_amount, 'reason', p_reason));
end $$;

create function admin_set_payout_status(p_payout uuid, p_status payout_status) returns void
language plpgsql security definer set search_path = public as $$
declare old payout_status;
begin
  perform _require_admin();
  select status into old from payouts where id = p_payout;
  perform _require(old is not null, 'not_found');
  perform _require(p_status in ('pending', 'paid') and old in ('pending', 'failed', 'processing'), 'invalid_state');
  update payouts set status = p_status, razorpayx_payout_id = case when p_status = 'pending' then null else razorpayx_payout_id end where id = p_payout;
  perform _audit(case when p_status = 'pending' then 'retry_payout' else 'mark_payout_paid' end, 'payout', p_payout::text, jsonb_build_object('from', old));
end $$;

create function admin_set_setting(p_key text, p_value jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare old jsonb;
begin
  perform _require_admin();
  select value into old from app_settings where key = p_key;
  perform _require(old is not null, 'unknown_setting');
  perform _require(jsonb_typeof(old) = jsonb_typeof(p_value), 'wrong_type');
  if p_key in ('platform_fee_pct', 'bill_cap_pct') then perform _require((p_value #>> '{}')::numeric between 0 and 50, 'out_of_range'); end if;
  if p_key = 'offer_expiry_minutes' then perform _require((p_value #>> '{}')::numeric between 5 and 240, 'out_of_range'); end if;
  update app_settings set value = p_value, updated_by = auth.uid(), updated_at = now() where key = p_key;
  perform _audit('set_setting', 'setting', p_key, jsonb_build_object('from', old, 'to', p_value));
end $$;

create function admin_set_service_interval(p_category text, p_months smallint, p_label text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _require_admin();
  perform _require(p_months between 1 and 60, 'out_of_range');
  insert into service_intervals (category, months, label) values (lower(trim(p_category)), p_months, p_label)
  on conflict (category) do update set months = excluded.months, label = excluded.label;
  perform _audit('set_service_interval', 'service_interval', p_category, jsonb_build_object('months', p_months, 'label', p_label));
end $$;

-- One call for the overview screen.
create function admin_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  res jsonb;
  price jsonb := '{"essential":2999,"plus":5999,"family_office":9999}';
begin
  perform _require_admin();
  select jsonb_build_object(
    'homes', (select count(*) from homes),
    'societies', (select count(*) from societies),
    'families', (select count(distinct profile_id) from residencies where ended_on is null and verified_at is not null),
    'managers', (select count(*) from profiles where role = 'manager' and suspended_at is null),
    'vendors_active', (select count(*) from vendors where active),
    'suspended_users', (select count(*) from profiles where suspended_at is not null),
    'pending_claims', (select count(*) from residencies where verified_at is null and ended_on is null),
    'subscriptions_active', (select count(*) from subscriptions where status = 'active'),
    'mrr', (select coalesce(sum((price ->> plan::text)::int), 0) from subscriptions where status = 'active'),
    'open_requests', (select count(*) from requests where status not in ('completed', 'cancelled')),
    'sla_breached', (select count(*) from requests where status not in ('completed', 'cancelled') and sla_due_at < now()),
    'completed_30d', (select count(*) from requests where status = 'completed' and completed_at > now() - interval '30 days'),
    'gmv_30d', (select coalesce(sum(b.amount), 0) from bill_lines b join requests r on r.id = b.request_id where r.completed_at > now() - interval '30 days'),
    'avg_rating_30d', (select round(avg(rating)::numeric, 1) from requests where rating is not null and completed_at > now() - interval '30 days'),
    'avg_completeness', (select coalesce(round(avg(completeness)), 0) from homes),
    'payouts_pending', (select count(*) from payouts where status in ('pending', 'failed')),
    'payouts_pending_amount', (select coalesce(sum(amount), 0) from payouts where status in ('pending', 'failed')),
    'by_status', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from requests group by status) s),
    'alerts', (select coalesce(jsonb_agg(a), '[]') from (
        select 'sla' as kind, 'SLA breached: ' || r.title || ' (' || h.unit || ')' as text, r.id as ref
          from requests r join homes h on h.id = r.home_id
         where r.status not in ('completed', 'cancelled') and r.sla_due_at < now()
        union all
        select 'payout', 'Payout failed: ' || v.name || ' · ₹' || p.amount, p.id::text
          from payouts p join vendors v on v.id = p.vendor_id where p.status = 'failed'
        union all
        select 'vendor', 'Low rating: ' || name || ' (' || rating || ')', id::text from vendors where active and rating > 0 and rating < 4.2
        union all
        select 'claim', 'Home claim waiting for verification', r.id::text from residencies r where r.verified_at is null and r.ended_on is null
        union all
        select 'wallet', 'Negative wallet: ' || unit || ' (₹' || wallet_balance || ')', id::text from homes where wallet_balance < -2000
        limit 30) a)
  ) into res;
  return res;
end $$;

-- Supabase grants EXECUTE on new functions to anon and authenticated by default.
-- Start from nothing, then allow only the app's endpoints.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  admin_set_role, admin_set_suspended, admin_update_profile, admin_save_society, admin_assign_manager,
  admin_reject_residency, admin_verify_residency, admin_save_vendor, admin_set_vendor_status, admin_reassign_vendor,
  admin_cancel_request, admin_wallet_adjust, admin_set_payout_status, admin_set_setting, admin_set_service_interval,
  admin_overview, setting, setting_num, i_am_active,
  find_home, create_home, claim_home, verify_residency, add_household_items, book_audit,
  create_request, send_message, propose_fix, approve_request, cancel_request, rate_request,
  respond_job_offer, advance_job, submit_job, move_out, refresh_completeness,
  my_role, is_admin, is_manager_of, my_residency, is_resident_of, can_see_home, my_vendor_id, can_see_residency
to authenticated;
grant execute on function generate_due_requests to service_role;

alter function public._require(boolean, text) set search_path = public;
