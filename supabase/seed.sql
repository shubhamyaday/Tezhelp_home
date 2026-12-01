-- Pilot seed: one society and its vendors. People (families, manager, vendor logins)
-- are created by signing in with phone OTP; then promote the manager and vendors:
--   update profiles set role = 'manager' where phone = '91XXXXXXXXXX';
--   update societies set manager_id = (select id from profiles where phone = '91XXXXXXXXXX');
--   update vendors set profile_id = (select id from profiles where phone = '91YYYYYYYYYY') where name = 'CoolCare Services';

insert into societies (id, name, locality, city, in_service, service_area) values
  ('00000000-0000-4000-8000-000000000001', 'DLF Park Place', 'Sector 54, Golf Course Road', 'Gurugram', true, 'Golf Course Road')
on conflict (id) do update set in_service = true, service_area = 'Golf Course Road';

-- a few well-known societies missing from the import list (skipped if already present)
insert into societies (name, locality, city)
select v.name, v.locality, 'Gurugram' from (values
  ('Nirvana Country', 'Sector 50'),
  ('DLF The Dahlias', 'Sector 54, Golf Course Road')) v(name, locality)
where not exists (select 1 from societies s where lower(s.name) = lower(v.name));

insert into vendors (name, person_name, phone, trades, rating, kyc_verified_at) values
  ('CoolCare Services', 'Ravi', '910000000001', '{ac,fridge,washing_machine,geyser}', 4.8, now()),
  ('Sharma Plumbing', 'Deepak', '910000000002', '{plumbing,ro}', 4.9, now()),
  ('CleanPro', 'Meena', '910000000003', '{cleaning,pest_control}', 4.7, now()),
  ('BrightSpark Electricals', 'Imran', '910000000004', '{electrical,inverter}', 4.6, now()),
  ('WoodWorks Carpentry', 'Suresh', '910000000005', '{carpentry}', 4.5, now())
on conflict do nothing;
