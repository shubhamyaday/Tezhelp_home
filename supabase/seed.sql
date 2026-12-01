-- Pilot seed: one society and its vendors. People (families, manager, vendor logins)
-- are created by signing in with phone OTP; then promote the manager and vendors:
--   update profiles set role = 'manager' where phone = '91XXXXXXXXXX';
--   update societies set manager_id = (select id from profiles where phone = '91XXXXXXXXXX');
--   update vendors set profile_id = (select id from profiles where phone = '91YYYYYYYYYY') where name = 'CoolCare Services';

insert into societies (id, name, locality, city) values
  ('00000000-0000-4000-8000-000000000001', 'DLF Park Place', 'Sector 54, Golf Course Road', 'Gurugram')
on conflict do nothing;

-- well-known Gurugram societies so families can find theirs; add more from Admin › Homes
insert into societies (name, locality, city) values
  ('DLF The Crest', 'Sector 54, Golf Course Road', 'Gurugram'),
  ('DLF The Dahlias', 'Sector 54, Golf Course Road', 'Gurugram'),
  ('La Lagune', 'Sector 54, Golf Course Road', 'Gurugram'),
  ('DLF The Magnolias', 'Sector 42, Golf Course Road', 'Gurugram'),
  ('DLF The Camellias', 'Sector 42, Golf Course Road', 'Gurugram'),
  ('M3M Golf Estate', 'Sector 65, Golf Course Extension Road', 'Gurugram'),
  ('Ireo Victory Valley', 'Sector 67, Golf Course Extension Road', 'Gurugram'),
  ('Nirvana Country', 'Sector 50', 'Gurugram')
on conflict do nothing;

insert into vendors (name, person_name, phone, trades, rating, kyc_verified_at) values
  ('CoolCare Services', 'Ravi', '910000000001', '{ac,fridge,washing_machine,geyser}', 4.8, now()),
  ('Sharma Plumbing', 'Deepak', '910000000002', '{plumbing,ro}', 4.9, now()),
  ('CleanPro', 'Meena', '910000000003', '{cleaning,pest_control}', 4.7, now()),
  ('BrightSpark Electricals', 'Imran', '910000000004', '{electrical,inverter}', 4.6, now()),
  ('WoodWorks Carpentry', 'Suresh', '910000000005', '{carpentry}', 4.5, now())
on conflict do nothing;
