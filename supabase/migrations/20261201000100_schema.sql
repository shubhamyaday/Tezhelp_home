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
