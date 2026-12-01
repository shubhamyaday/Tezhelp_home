-- TezHelp: full database setup in one file. Paste into Supabase › SQL Editor on a NEW project and Run.
-- Contains all migrations (schema, security, endpoints, storage/realtime, admin) + pilot seed.

-- ===== migrations/20261201000100_schema.sql =====
-- TezHelp schema.
-- Two layers:
--   HOUSE LAYER  (homes, rooms, assets, house_systems, known_issues, maintenance_tasks,
--                 requests' work history) is keyed to the address and is never deleted.
--   PEOPLE LAYER (residencies, staff, bills, documents, preferences) belongs to a
--                 residency and is archived when that residency ends (move-out).

-- ---------- enums ----------
create type app_role        as enum ('family', 'manager', 'vendor', 'admin');
create type plan_id         as enum ('essential', 'plus', 'family_office');
create type home_type       as enum ('flat', 'villa', 'independent_house');
create type room_kind       as enum ('bedroom', 'bathroom', 'kitchen', 'living', 'dining', 'balcony', 'utility', 'study', 'pooja', 'parking', 'terrace', 'other');
create type system_kind     as enum ('electrical', 'water', 'gas', 'inverter', 'internet', 'lift', 'security', 'other');
create type residency_kind  as enum ('owner', 'tenant', 'family_member', 'nri_owner');
create type request_status  as enum ('new', 'awaiting_approval', 'vendor_booked', 'in_progress', 'completed', 'cancelled');
create type request_source  as enum ('app', 'whatsapp', 'calendar', 'manager');
create type job_step        as enum ('offered', 'accepted', 'on_the_way', 'working', 'submitted');
create type offer_status    as enum ('offered', 'accepted', 'declined', 'expired');
create type task_status     as enum ('pending', 'requested', 'done', 'skipped');
create type sub_status      as enum ('created', 'active', 'halted', 'cancelled', 'completed');
create type payout_status   as enum ('pending', 'processing', 'paid', 'failed');

-- ---------- people & roles ----------
create table profiles (
  id               uuid primary key references auth.users on delete cascade,
  role             app_role not null default 'family',
  full_name        text not null default '',
  phone            text unique,
  language         text not null default 'en',
  expo_push_token  text,
  created_at       timestamptz not null default now()
);

-- ---------- HOUSE LAYER ----------
create table societies (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  locality    text not null default '',
  city        text not null,
  pin_code    text,
  lat         double precision,
  lng         double precision,
  -- building knowledge shared by every home here (water timings, lift booking, repair rules)
  notes       text not null default '',
  manager_id  uuid references profiles,
  created_at  timestamptz not null default now()
);

create table homes (
  id              uuid primary key default gen_random_uuid(),
  society_id      uuid references societies,
  tower           text not null default '',
  unit            text not null,
  address_line    text not null default '',
  lat             double precision,
  lng             double precision,
  home_type       home_type not null default 'flat',
  bhk             smallint check (bhk between 1 and 10),
  carpet_sqft     integer,
  floor           smallint,
  year_built      smallint,
  manager_id      uuid references profiles,
  plan            plan_id,
  completeness    smallint not null default 0 check (completeness between 0 and 100),
  wallet_balance  integer not null default 0, -- rupees; maintained by wallet_ledger trigger
  created_at      timestamptz not null default now(),
  unique (society_id, tower, unit)
);

create table rooms (
  id          uuid primary key default gen_random_uuid(),
  home_id     uuid not null references homes on delete cascade,
  kind        room_kind not null,
  name        text not null,
  photo_path  text,
  sort        smallint not null default 0
);

create table assets (
  id                uuid primary key default gen_random_uuid(),
  home_id           uuid not null references homes on delete cascade,
  room_id           uuid references rooms on delete set null,
  category          text not null,          -- 'ac', 'geyser', 'ro', 'fridge', ...
  brand             text,
  model             text,
  serial            text,
  capacity          text,                   -- '1.5 ton', '25 L'
  manufactured_on   date,
  purchased_on      date,
  warranty_until    date,
  amc_until         date,
  last_service_on   date,
  service_every_months smallint,            -- null = use category default
  label_photo_path  text,
  manual_url        text,
  notes             text not null default '', -- e.g. 'drain pipe runs behind wardrobe'
  ai_extracted      jsonb,                  -- raw output of the label reader, for audit
  retired_on        date,
  created_by        uuid references profiles,
  created_at        timestamptz not null default now()
);

create table house_systems (
  id             uuid primary key default gen_random_uuid(),
  home_id        uuid not null references homes on delete cascade,
  kind           system_kind not null,
  details        jsonb not null default '{}',  -- e.g. {"tank_litres":1000,"source":"borewell+municipal"}
  location_note  text not null default '',     -- 'DB panel inside utility cupboard, left'
  photo_path     text,
  updated_at     timestamptz not null default now()
);

create table known_issues (
  id          uuid primary key default gen_random_uuid(),
  home_id     uuid not null references homes on delete cascade,
  room_id     uuid references rooms on delete set null,
  asset_id    uuid references assets on delete set null,
  title       text not null,
  detail      text not null default '',
  resolved_at timestamptz,
  created_by  uuid references profiles,
  created_at  timestamptz not null default now()
);

create table maintenance_tasks (
  id          uuid primary key default gen_random_uuid(),
  home_id     uuid not null references homes on delete cascade,
  asset_id    uuid references assets on delete cascade,
  title       text not null,
  due_on      date not null,
  status      task_status not null default 'pending',
  request_id  text,
  created_at  timestamptz not null default now()
);

-- ---------- PEOPLE LAYER ----------
create table residencies (
  id                      uuid primary key default gen_random_uuid(),
  home_id                 uuid not null references homes on delete cascade,
  profile_id              uuid not null references profiles on delete cascade,
  kind                    residency_kind not null,
  approve_limit           integer,            -- rupees; null = no limit
  adults                  smallint not null default 1,
  kids                    smallint not null default 0,
  pets                    text not null default '',
  started_on              date not null default current_date,
  ended_on                date,
  verified_at             timestamptz,        -- set when owner/RWA/manager verifies a claim
  consent_house_record_at timestamptz,        -- DPDP: consent that the house record outlives the stay
  created_at              timestamptz not null default now()
);
create unique index one_active_residency on residencies (home_id, profile_id) where ended_on is null;

create table staff (
  id              uuid primary key default gen_random_uuid(),
  home_id         uuid not null references homes on delete cascade,
  residency_id    uuid not null references residencies on delete cascade,
  name            text not null,
  role            text not null,
  phone           text,
  hours           text,
  monthly_salary  integer,
  active          boolean not null default true
);

create table staff_leaves (
  id             uuid primary key default gen_random_uuid(),
  staff_id       uuid not null references staff on delete cascade,
  from_date      date not null,
  to_date        date not null,
  backup_needed  boolean not null default false
);

create table bills (
  id            uuid primary key default gen_random_uuid(),
  home_id       uuid not null references homes on delete cascade,
  residency_id  uuid not null references residencies on delete cascade,
  kind          text not null,      -- 'society_dues', 'electricity', 'insurance', ...
  provider      text not null default '',
  account_ref   text,
  amount        integer,
  due_on        date,
  autopay       boolean not null default false,
  paid_at       timestamptz
);

create table documents (
  id            uuid primary key default gen_random_uuid(),
  home_id       uuid not null references homes on delete cascade,
  residency_id  uuid references residencies on delete cascade, -- null = house document (e.g. appliance invoice)
  kind          text not null,
  title         text not null,
  storage_path  text not null,
  expires_on    date,
  created_at    timestamptz not null default now()
);

create table preferences (
  residency_id  uuid primary key references residencies on delete cascade,
  visit_hours   text not null default '',
  rules         text not null default '',   -- 'ring, do not knock (dog)'
  channel       text not null default 'whatsapp',
  updated_at    timestamptz not null default now()
);

-- ---------- OPERATIONS ----------
create table vendors (
  id                 uuid primary key default gen_random_uuid(),
  profile_id         uuid unique references profiles,
  name               text not null,
  person_name        text not null default '',
  phone              text,
  trades             text[] not null default '{}',
  rating             numeric(2,1) not null default 0,
  kyc_verified_at    timestamptz,
  razorpay_fund_account_id text,
  active             boolean not null default true,
  created_at         timestamptz not null default now()
);

create sequence request_seq start 1001;

create table requests (
  id             text primary key default ('T-' || nextval('request_seq')),
  home_id        uuid not null references homes on delete cascade,
  residency_id   uuid references residencies on delete set null, -- who asked; cleared on move-out
  room_id        uuid references rooms on delete set null,
  asset_id       uuid references assets on delete set null,
  title          text not null,
  detail         text not null default '',
  category       text,
  source         request_source not null default 'app',
  status         request_status not null default 'new',
  ai_triage      jsonb,          -- {"summary","category","likely_cause","urgency","vendor_trade"}
  ai_draft       text,
  vendor_id      uuid references vendors,
  slot_start     timestamptz,
  slot_end       timestamptz,
  estimate       integer,
  approved_by    uuid references profiles,
  approved_at    timestamptz,
  job_step       job_step,
  sla_due_at     timestamptz not null default now() + interval '4 hours',
  rating         smallint check (rating between 1 and 5),
  rating_comment text,
  completed_at   timestamptz,
  created_at     timestamptz not null default now()
);
alter table maintenance_tasks add constraint maintenance_request_fk foreign key (request_id) references requests on delete set null;

create table request_events (
  id          bigint generated always as identity primary key,
  request_id  text not null references requests on delete cascade,
  label       text not null,
  actor       uuid references profiles,
  at          timestamptz not null default now()
);

create table job_offers (
  id          uuid primary key default gen_random_uuid(),
  request_id  text not null references requests on delete cascade,
  vendor_id   uuid not null references vendors,
  payout      integer not null,
  expires_at  timestamptz not null default now() + interval '15 minutes',
  status      offer_status not null default 'offered',
  created_at  timestamptz not null default now()
);

create table bill_lines (
  id          bigint generated always as identity primary key,
  request_id  text not null references requests on delete cascade,
  label       text not null,
  amount      integer not null check (amount >= 0)
);

create table proof_photos (
  id            bigint generated always as identity primary key,
  request_id    text not null references requests on delete cascade,
  kind          text not null check (kind in ('before', 'after')),
  storage_path  text not null,
  uploaded_at   timestamptz not null default now()
);

create table messages (
  id                   bigint generated always as identity primary key,
  home_id              uuid not null references homes on delete cascade,
  residency_id         uuid references residencies on delete set null,
  sender               uuid references profiles,
  from_role            app_role not null,
  body                 text not null,
  media_path           text,
  wa_message_id        text unique,
  proposal_request_id  text references requests on delete set null,
  created_at           timestamptz not null default now()
);

create table subscriptions (
  id                        uuid primary key default gen_random_uuid(),
  home_id                   uuid not null references homes on delete cascade,
  residency_id              uuid references residencies on delete set null,
  plan                      plan_id not null,
  status                    sub_status not null default 'created',
  razorpay_subscription_id  text unique,
  current_period_end        timestamptz,
  created_at                timestamptz not null default now()
);

create table wallet_ledger (
  id                   bigint generated always as identity primary key,
  home_id              uuid not null references homes on delete cascade,
  amount               integer not null, -- + top-up, - spend
  reason               text not null,
  request_id           text references requests on delete set null,
  razorpay_payment_id  text unique,
  created_at           timestamptz not null default now()
);

create table payouts (
  id                   uuid primary key default gen_random_uuid(),
  vendor_id            uuid not null references vendors,
  request_id           text not null unique references requests,
  amount               integer not null,
  status               payout_status not null default 'pending',
  razorpayx_payout_id  text unique,
  created_at           timestamptz not null default now()
);

-- ---------- indexes ----------
create index on rooms (home_id);
create index on assets (home_id);
create index on house_systems (home_id);
create index on maintenance_tasks (status, due_on);
create index on residencies (profile_id) where ended_on is null;
create index on requests (home_id, created_at desc);
create index on requests (vendor_id) where status <> 'completed';
create index on requests (status, sla_due_at);
create index on messages (home_id, created_at);
create index on job_offers (vendor_id, status);
create index on wallet_ledger (home_id);

-- ---------- service intervals (months) by category ----------
create table service_intervals (
  category text primary key,
  months   smallint not null,
  label    text not null
);
insert into service_intervals values
  ('ac', 6, 'AC service'),
  ('ro', 4, 'RO filter change'),
  ('geyser', 12, 'Geyser descaling'),
  ('chimney', 6, 'Chimney cleaning'),
  ('water_tank', 6, 'Water tank cleaning'),
  ('washing_machine', 12, 'Washing machine service'),
  ('fridge', 12, 'Fridge service'),
  ('inverter', 6, 'Inverter battery check'),
  ('pest_control', 3, 'Pest control');

-- ---------- wallet balance kept in sync ----------
create function sync_wallet() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update homes set wallet_balance = wallet_balance + new.amount where id = new.home_id;
  return new;
end $$;
create trigger wallet_ledger_sync after insert on wallet_ledger for each row execute function sync_wallet();

-- ---------- maintenance task generated whenever an asset's service date changes ----------
create function plan_next_service() returns trigger language plpgsql security definer set search_path = public as $$
declare
  m smallint;
  lbl text;
  base date;
begin
  select coalesce(new.service_every_months, si.months), coalesce(si.label, initcap(new.category) || ' service')
    into m, lbl
    from (select 1) x left join service_intervals si on si.category = new.category;
  if m is null or new.retired_on is not null then return new; end if;
  base := coalesce(new.last_service_on, new.purchased_on, new.manufactured_on, current_date);
  delete from maintenance_tasks where asset_id = new.id and status = 'pending';
  insert into maintenance_tasks (home_id, asset_id, title, due_on)
  values (new.home_id, new.id, lbl, (base + make_interval(months => m))::date);
  return new;
end $$;
create trigger asset_plan_service
  after insert or update of last_service_on, service_every_months, retired_on on assets
  for each row execute function plan_next_service();

-- ===== migrations/20261201000200_security.sql =====
-- Row-level security. Clients read tables directly through the Supabase API (PostgREST);
-- every write that changes state goes through the RPC functions in the next migration.

-- ---------- helper functions (security definer so they can read across RLS) ----------
create function my_role() returns app_role language sql stable security definer set search_path = public as $$
  select coalesce((select role from profiles where id = auth.uid()), 'family'::app_role);
$$;

create function is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select my_role() = 'admin';
$$;

create function is_manager_of(h uuid) returns boolean language sql stable security definer set search_path = public as $$
  select is_admin() or exists (select 1 from homes where id = h and manager_id = auth.uid());
$$;

create function my_residency(h uuid) returns uuid language sql stable security definer set search_path = public as $$
  select id from residencies
   where home_id = h and profile_id = auth.uid() and ended_on is null and verified_at is not null
   limit 1;
$$;

create function is_resident_of(h uuid) returns boolean language sql stable security definer set search_path = public as $$
  select my_residency(h) is not null;
$$;

create function can_see_home(h uuid) returns boolean language sql stable security definer set search_path = public as $$
  select is_resident_of(h) or is_manager_of(h);
$$;

create function my_vendor_id() returns uuid language sql stable security definer set search_path = public as $$
  select id from vendors where profile_id = auth.uid();
$$;

-- People-layer rows are visible to the residency they belong to (while it is active)
-- and to the home's manager.
create function can_see_residency(r uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from residencies x
     where x.id = r
       and ((x.profile_id = auth.uid() and x.ended_on is null) or is_manager_of(x.home_id))
  );
$$;

-- ---------- enable RLS everywhere ----------
alter table profiles          enable row level security;
alter table societies         enable row level security;
alter table homes             enable row level security;
alter table rooms             enable row level security;
alter table assets            enable row level security;
alter table house_systems     enable row level security;
alter table known_issues      enable row level security;
alter table maintenance_tasks enable row level security;
alter table residencies       enable row level security;
alter table staff             enable row level security;
alter table staff_leaves      enable row level security;
alter table bills             enable row level security;
alter table documents         enable row level security;
alter table preferences       enable row level security;
alter table vendors           enable row level security;
alter table requests          enable row level security;
alter table request_events    enable row level security;
alter table job_offers        enable row level security;
alter table bill_lines        enable row level security;
alter table proof_photos      enable row level security;
alter table messages          enable row level security;
alter table subscriptions     enable row level security;
alter table wallet_ledger     enable row level security;
alter table payouts           enable row level security;
alter table service_intervals enable row level security;

-- ---------- profiles ----------
create policy profiles_self_read on profiles for select using (id = auth.uid() or is_admin());
create policy profiles_self_update on profiles for update using (id = auth.uid())
  with check (id = auth.uid() and role = my_role());
-- managers can see the people they serve
create policy profiles_manager_read on profiles for select using (
  exists (select 1 from residencies r join homes h on h.id = r.home_id
           where r.profile_id = profiles.id and h.manager_id = auth.uid())
);

-- ---------- house layer ----------
create policy societies_read on societies for select using (auth.uid() is not null);
create policy homes_read on homes for select using (can_see_home(id));
create policy rooms_read on rooms for select using (can_see_home(home_id));
create policy assets_read on assets for select using (can_see_home(home_id));
create policy systems_read on house_systems for select using (can_see_home(home_id));
create policy issues_read on known_issues for select using (can_see_home(home_id));
create policy tasks_read on maintenance_tasks for select using (can_see_home(home_id));
create policy intervals_read on service_intervals for select using (true);

-- managers edit house-layer detail directly (the audit app); families edit rooms
create policy rooms_write on rooms for all using (can_see_home(home_id)) with check (can_see_home(home_id));
create policy assets_write on assets for all using (is_manager_of(home_id)) with check (is_manager_of(home_id));
create policy systems_write on house_systems for all using (is_manager_of(home_id)) with check (is_manager_of(home_id));
create policy issues_write on known_issues for all using (is_manager_of(home_id)) with check (is_manager_of(home_id));
create policy tasks_write on maintenance_tasks for update using (is_manager_of(home_id));

-- vendors see the house layer only for homes where they hold an open job
create policy assets_vendor_read on assets for select using (
  exists (select 1 from requests r where r.home_id = assets.home_id and r.vendor_id = my_vendor_id() and r.status in ('vendor_booked', 'in_progress'))
);
create policy issues_vendor_read on known_issues for select using (
  exists (select 1 from requests r where r.home_id = known_issues.home_id and r.vendor_id = my_vendor_id() and r.status in ('vendor_booked', 'in_progress'))
);

-- ---------- people layer ----------
create policy residencies_read on residencies for select using (profile_id = auth.uid() or is_manager_of(home_id));
create policy staff_rw on staff for all using (can_see_residency(residency_id)) with check (can_see_residency(residency_id));
create policy leaves_rw on staff_leaves for all
  using (exists (select 1 from staff s where s.id = staff_id and can_see_residency(s.residency_id)))
  with check (exists (select 1 from staff s where s.id = staff_id and can_see_residency(s.residency_id)));
create policy bills_rw on bills for all using (can_see_residency(residency_id)) with check (can_see_residency(residency_id));
create policy documents_read on documents for select using (
  (residency_id is null and can_see_home(home_id)) or (residency_id is not null and can_see_residency(residency_id))
);
create policy documents_write on documents for insert with check (
  (residency_id is null and is_manager_of(home_id)) or (residency_id is not null and can_see_residency(residency_id))
);
create policy preferences_rw on preferences for all using (can_see_residency(residency_id)) with check (can_see_residency(residency_id));

-- ---------- operations ----------
create policy vendors_read on vendors for select using (auth.uid() is not null);
create policy requests_read on requests for select using (can_see_home(home_id) or vendor_id = my_vendor_id());
create policy events_read on request_events for select using (
  exists (select 1 from requests r where r.id = request_id and (can_see_home(r.home_id) or r.vendor_id = my_vendor_id()))
);
create policy offers_read on job_offers for select using (
  vendor_id = my_vendor_id() or exists (select 1 from requests r where r.id = request_id and is_manager_of(r.home_id))
);
create policy lines_read on bill_lines for select using (
  exists (select 1 from requests r where r.id = request_id and (can_see_home(r.home_id) or r.vendor_id = my_vendor_id()))
);
create policy photos_read on proof_photos for select using (
  exists (select 1 from requests r where r.id = request_id and (can_see_home(r.home_id) or r.vendor_id = my_vendor_id()))
);
create policy photos_vendor_insert on proof_photos for insert with check (
  exists (select 1 from requests r where r.id = request_id and r.vendor_id = my_vendor_id() and r.status = 'in_progress')
);
-- residents see the home's conversation from the start of their stay; managers see all
create policy messages_read on messages for select using (
  is_manager_of(home_id)
  or (is_resident_of(home_id)
      and created_at >= (select r.started_on from residencies r where r.id = my_residency(home_id)))
);
create policy subs_read on subscriptions for select using (can_see_home(home_id));
create policy wallet_read on wallet_ledger for select using (can_see_home(home_id));
create policy payouts_read on payouts for select using (vendor_id = my_vendor_id() or is_admin());

-- ---------- new auth user -> profile ----------
create function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, phone, full_name)
  values (new.id, new.phone, coalesce(new.raw_user_meta_data->>'full_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- ===== migrations/20261201000300_rpc.sql =====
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

-- ===== migrations/20261201000400_storage_realtime.sql =====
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

-- ===== migrations/20261201000500_admin.sql =====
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

revoke execute on all functions in schema public from public, anon;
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

-- ===== seed.sql =====
-- Pilot seed: one society and its vendors. People (families, manager, vendor logins)
-- are created by signing in with phone OTP; then promote the manager and vendors:
--   update profiles set role = 'manager' where phone = '91XXXXXXXXXX';
--   update societies set manager_id = (select id from profiles where phone = '91XXXXXXXXXX');
--   update vendors set profile_id = (select id from profiles where phone = '91YYYYYYYYYY') where name = 'CoolCare Services';

insert into societies (id, name, locality, city, pin_code, lat, lng, notes) values
  ('00000000-0000-4000-8000-000000000001', 'Lakeside Residency', 'Whitefield', 'Bengaluru', '560066', 12.9698, 77.7500,
   'Water supply 6–9 am and 6–9 pm. Lift booking needed for deliveries over 50 kg (call the facility desk). No drilling 1–4 pm or Sundays.')
on conflict do nothing;

insert into vendors (name, person_name, phone, trades, rating, kyc_verified_at) values
  ('CoolCare Services', 'Ravi', '910000000001', '{ac,fridge,washing_machine,geyser}', 4.8, now()),
  ('Sharma Plumbing', 'Deepak', '910000000002', '{plumbing,ro}', 4.9, now()),
  ('CleanPro', 'Meena', '910000000003', '{cleaning,pest_control}', 4.7, now()),
  ('BrightSpark Electricals', 'Imran', '910000000004', '{electrical,inverter}', 4.6, now()),
  ('WoodWorks Carpentry', 'Suresh', '910000000005', '{carpentry}', 4.5, now())
on conflict do nothing;
-- 6-digit PIN sign-in (used until SMS OTP is switched on).
-- PINs are bcrypt-hashed; only the service role (the pin-auth Edge Function) can touch them.
create extension if not exists pgcrypto with schema extensions;

create table auth_pins (
  user_id       uuid primary key references auth.users(id) on delete cascade,
  pin_hash      text not null,
  failed        int not null default 0,
  locked_until  timestamptz,
  updated_at    timestamptz not null default now()
);
alter table auth_pins enable row level security;   -- no policies: invisible to app users
revoke all on auth_pins from public, anon, authenticated;

-- does this phone already have a PIN?
create function pin_status(p_phone text) returns jsonb
language sql security definer set search_path = public, extensions as $$
  select jsonb_build_object(
    'has_account', exists (select 1 from profiles where phone = p_phone),
    'has_pin', exists (select 1 from profiles p join auth_pins a on a.user_id = p.id where p.phone = p_phone));
$$;

create function pin_set(p_user uuid, p_pin text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform _require(p_pin ~ '^\d{6}$', 'pin_must_be_6_digits');
  perform _require(p_pin !~ '^(\d)\1{5}$' and p_pin not in ('123456', '654321', '012345', '123123'), 'pin_too_simple');
  insert into auth_pins (user_id, pin_hash) values (p_user, crypt(p_pin, gen_salt('bf', 10)))
  on conflict (user_id) do update set pin_hash = excluded.pin_hash, failed = 0, locked_until = null, updated_at = now();
end $$;

-- checks a PIN; 5 wrong tries lock the number for 15 minutes
create function pin_verify(p_phone text, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid; rec auth_pins;
begin
  select id into uid from profiles where phone = p_phone;
  if uid is null then return jsonb_build_object('ok', false, 'error', 'no_account'); end if;
  select * into rec from auth_pins where user_id = uid for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'no_pin'); end if;
  if rec.locked_until is not null and rec.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'locked', 'locked_until', rec.locked_until);
  end if;
  if rec.pin_hash = crypt(coalesce(p_pin, ''), rec.pin_hash) then
    update auth_pins set failed = 0, locked_until = null where user_id = uid;
    return jsonb_build_object('ok', true, 'user_id', uid);
  end if;
  update auth_pins set failed = case when rec.failed + 1 >= 5 then 0 else rec.failed + 1 end,
         locked_until = case when rec.failed + 1 >= 5 then now() + interval '15 minutes' else null end
   where user_id = uid;
  if rec.failed + 1 >= 5 then
    return jsonb_build_object('ok', false, 'error', 'locked', 'locked_until', now() + interval '15 minutes');
  end if;
  return jsonb_build_object('ok', false, 'error', 'wrong_pin', 'attempts_left', 5 - (rec.failed + 1));
end $$;

create function pin_clear(p_user uuid) returns void
language sql security definer set search_path = public as $$
  delete from auth_pins where user_id = p_user;
$$;

revoke execute on function pin_status(text), pin_set(uuid, text), pin_verify(text, text), pin_clear(uuid)
  from public, anon, authenticated;
grant execute on function pin_status(text), pin_set(uuid, text), pin_verify(text, text), pin_clear(uuid)
  to service_role;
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
-- Launch focus: premium Golf Course Road societies only. Everyone else can join a waitlist.
alter table societies add column if not exists in_service boolean not null default false;
alter table societies add column if not exists service_area text;

-- duplicates of list entries added by hand earlier (no homes attached)
delete from societies s where s.source_ref is null and s.name in ('DLF The Camellias', 'La Lagune')
  and not exists (select 1 from homes h where h.society_id = s.id);

update societies set in_service = true, service_area = 'Golf Course Road'
 where source_ref in ('s5336443','s5000012','s5001751','s5030813','s5029719','s5001750','s5001762','s5001755','s5001038','s5001040','s5040266','s5033259','s5116953','s5001437','s5000188','s5000581','s5000139','s5010008','s5010014','s5212335','s5285889','s5285729','s5285215','s5284623','s5001435','s5001049','s5001041','s5001759','s5001033','s5010375','s5001448')
    or id = '00000000-0000-4000-8000-000000000001'
    or (source_ref is null and name = 'DLF The Dahlias');

create table if not exists waitlist (
  id          bigint generated always as identity primary key,
  society_id  uuid references societies on delete cascade,
  profile_id  uuid references profiles on delete cascade,
  created_at  timestamptz not null default now(),
  unique (society_id, profile_id)
);
alter table waitlist enable row level security;
create policy waitlist_admin_read on waitlist for select using (is_admin());

create function join_waitlist(p_society uuid) returns void
language sql security definer set search_path = public as $$
  insert into waitlist (society_id, profile_id) values (p_society, auth.uid()) on conflict do nothing;
$$;

-- homes can only be created in societies we serve (admins can override)
create function _require_service_area() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform _require(is_admin() or exists (select 1 from societies where id = new.society_id and in_service), 'not_in_service_area');
  return new;
end $$;
create trigger homes_service_area before insert on homes for each row execute function _require_service_area();

create function admin_set_service_area(p_society uuid, p_on boolean, p_area text default 'Golf Course Road') returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _require_admin();
  update societies set in_service = p_on, service_area = case when p_on then p_area end where id = p_society;
  perform _require(found, 'not_found');
  perform _audit(case when p_on then 'open_society' else 'close_society' end, 'society', p_society::text);
end $$;

-- ---------- membership plans, managed by admins ----------
create table if not exists plans (
  id                plan_id primary key,
  name              text not null,
  tagline           text not null default '',
  price_month       int not null check (price_month >= 0),
  benefits          text[] not null default '{}',
  auto_approve_upto int not null default 2000,   -- AI may book jobs up to this amount without asking
  highlight         boolean not null default false,
  active            boolean not null default true,
  sort              smallint not null default 0,
  razorpay_plan_id  text,                         -- created on demand at this price
  razorpay_price    int,
  updated_at        timestamptz not null default now()
);
alter table plans enable row level security;
create policy plans_read on plans for select using (true);

insert into plans (id, name, tagline, price_month, benefits, auto_approve_upto, highlight, sort) values
 ('essential', 'Essential', 'Your home, remembered and on autopilot', 2999,
  array['AI home manager on chat, 24×7', '3D home profile with every appliance', 'Automatic service & renewal reminders', 'Vetted vendors with proof of work', 'Up to 8 requests a month'], 1500, false, 1),
 ('plus', 'Plus', 'Everything handled, nothing to chase', 5999,
  array['Everything in Essential', 'Unlimited requests', 'Preventive maintenance booked for you', 'Home staff & backup help', 'Priority 2-hour response'], 3000, true, 2),
 ('family_office', 'Family Office', 'For homes that must never skip a beat', 9999,
  array['Everything in Plus', 'Monthly home health visit', 'Parents care & NRI property support', 'Dedicated manager escalation line', 'Annual home report'], 5000, false, 3)
on conflict (id) do nothing;

create function admin_save_plan(p_id plan_id, p_name text, p_tagline text, p_price int, p_benefits text[],
                                p_auto_approve int, p_highlight boolean, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _require_admin();
  perform _require(length(trim(p_name)) > 0, 'name_required');
  perform _require(p_price >= 0 and p_price <= 1000000, 'price_out_of_range');
  update plans set name = trim(p_name), tagline = coalesce(p_tagline, ''), price_month = p_price,
         benefits = coalesce(p_benefits, '{}'), auto_approve_upto = greatest(0, coalesce(p_auto_approve, 0)),
         highlight = coalesce(p_highlight, false), active = coalesce(p_active, true), updated_at = now()
   where id = p_id;
  perform _require(found, 'not_found');
  perform _audit('save_plan', 'plan', p_id::text, jsonb_build_object('price', p_price, 'active', p_active));
end $$;

create or replace function admin_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  res jsonb;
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
    'mrr', (select coalesce(sum(p.price_month), 0) from subscriptions s join plans p on p.id = s.plan where s.status = 'active'),
    'waitlist', (select count(*) from waitlist),
    'service_societies', (select count(*) from societies where in_service),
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

revoke execute on function join_waitlist(uuid), _require_service_area(), admin_set_service_area(uuid, boolean, text),
  admin_save_plan(plan_id, text, text, int, text[], int, boolean, boolean), admin_overview() from public, anon, authenticated;
grant execute on function join_waitlist(uuid), admin_set_service_area(uuid, boolean, text),
  admin_save_plan(plan_id, text, text, int, text[], int, boolean, boolean), admin_overview() to authenticated;
