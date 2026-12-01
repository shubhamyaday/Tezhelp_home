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
