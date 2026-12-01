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
