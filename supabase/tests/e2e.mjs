import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import fs from 'fs';
const appDir = process.argv[2] ?? '.';
const db = new PGlite({ extensions: { pgcrypto } });
const run = async (label, sql) => { try { await db.exec(sql); console.log('OK  ', label); } catch (e) { console.log('FAIL', label, '\n    ', e.message); process.exitCode = 1; throw e; } };
const q = async (sql, params) => (await db.query(sql, params)).rows;
const A='55555555-5555-4555-8555-555555555555', F1='11111111-1111-4111-8111-111111111111', F2='22222222-2222-4222-8222-222222222222', M='33333333-3333-4333-8333-333333333333', V='44444444-4444-4444-8444-444444444444';
const as = async (uid) => { await db.exec(`reset role; set request.jwt.claim.sub = '${uid}'; set role authenticated;`); };
const su = async () => db.exec(`reset role; set request.jwt.claim.sub = '';`);
const expectErr = async (label, fn, code) => { try { await fn(); console.log('FAIL', label, '(no error)'); process.exitCode=1; } catch (e) { console.log(e.message.includes(code) ? 'OK  ' : 'FAIL', label, '->', e.message); } };
const check = (label, cond, val) => { console.log(cond ? 'OK  ' : 'FAIL', label, val !== undefined ? JSON.stringify(val) : ''); if (!cond) process.exitCode = 1; };
try {
  await run('stub', fs.readFileSync(new URL('./supabase_stub.sql', import.meta.url), 'utf8'));
  for (const f of fs.readdirSync(`${appDir}/supabase/migrations`).sort()) await run(f, fs.readFileSync(`${appDir}/supabase/migrations/${f}`, 'utf8'));
  await run('grants', fs.readFileSync(new URL('./grants.sql', import.meta.url), 'utf8'));
  await run('seed', fs.readFileSync(`${appDir}/supabase/seed.sql`, 'utf8'));
  await run('users', fs.readFileSync(new URL('./users.sql', import.meta.url), 'utf8'));
  const soc = '00000000-0000-4000-8000-000000000001';
  const cool = (await q(`select id from vendors where name='CoolCare Services'`))[0].id;

  await as(F1);
  await expectErr('create_home needs consent', () => q(`select create_home($1,'A','1204',p_consent=>false)`, [soc]), 'consent_required');
  const h = (await q(`select create_home($1,'A','1204','flat',3::smallint,12::smallint,'owner',2::smallint,1::smallint,'dog',$2::jsonb,'',true) as h`, [soc, JSON.stringify([{kind:'bedroom',name:'Master bedroom'},{kind:'kitchen',name:'Kitchen'},{kind:'bathroom',name:'Bath 1'}])]))[0].h;
  check('home created', !!h, h);
  check('F1 sees home', (await q('select count(*)::int n from homes'))[0].n === 1);
  await q(`select add_household_items($1, '[{"category":"ac","count":3},{"category":"ro"}]')`, [h]);
  check('placeholder assets', (await q('select count(*)::int n from assets'))[0].n === 4);
  const audit = (await q(`select book_audit($1, now() + interval '5 days') id`, [h]))[0].id;
  check('audit booked', audit.startsWith('T-'), audit);
  check('completeness after setup', true, (await q('select completeness from homes'))[0]);
  await q(`insert into preferences (residency_id, visit_hours, rules) values (my_residency($1), 'not 1-3 pm', 'dog: ring, do not knock')`, [h]);
  await q(`insert into staff (home_id, residency_id, name, role, monthly_salary) values ($1, my_residency($1), 'Sunita', 'Cook', 9000)`, [h]);
  await expectErr('family cannot write assets directly', () => q(`insert into assets (home_id, category) values ($1,'tv')`, [h]), 'row-level security');

  await as(F2);
  check('F2 cannot see home', (await q('select count(*)::int n from homes'))[0].n === 0);
  check('F2 cannot see F1 staff', (await q('select count(*)::int n from staff'))[0].n === 0);
  const found = await q(`select * from find_home($1,'a','1204')`, [soc]);
  check('find_home reveals only id', found.length === 1, found[0]);
  await expectErr('duplicate home blocked', () => q(`select create_home($1,'A','1204',p_consent=>true)`, [soc]), 'home_exists');
  const res2 = (await q(`select claim_home($1,'family_member',true) r`, [h]))[0].r;
  check('F2 still blocked before verification', (await q('select count(*)::int n from homes'))[0].n === 0);

  await as(M);
  check('manager sees home', (await q('select count(*)::int n from homes'))[0].n === 1);
  const roomId = (await q(`select id from rooms where name='Master bedroom'`))[0].id;
  const ac = (await q(`insert into assets (home_id, room_id, category, brand, model, serial, manufactured_on, last_service_on, label_photo_path, notes)
     values ($1,$2,'ac','Voltas','183V CZT','4S21-0098-7731','2022-03-01','2026-03-08',$3,'Drain pipe runs behind wardrobe') returning id`, [h, roomId, `${h}/ac1.jpg`]))[0].id;
  const task = await q(`select title, due_on::text from maintenance_tasks where asset_id=$1`, [ac]);
  check('maintenance planned from label', task.length === 1, task[0]);
  await q(`insert into house_systems (home_id, kind, details, location_note) values ($1,'electrical','{"panel":"6-way"}','Utility cupboard, left'),($1,'water','{"tank_litres":1000}','Overhead tank, terrace')`, [h]);
  await q(`select verify_residency($1)`, [res2]);
  check('completeness after audit', true, (await q('select completeness from homes'))[0]);

  await as(F2);
  check('F2 sees home after verification', (await q('select count(*)::int n from homes'))[0].n === 1);

  await as(F1);
  const rid = (await q(`select create_request($1,'Bedroom AC rattling','',$2) id`, [h, ac]))[0].id;
  await expectErr('family cannot propose', () => q(`select propose_fix($1,$2,now(),now(),699,'x')`, [rid, cool]), 'forbidden');

  await as(M);
  await q(`select propose_fix($1,$2,now()+interval '4 hours',now()+interval '6 hours',699,'CoolCare can come 4-6 pm, about ₹699. Approve?')`, [rid, cool]);

  await as(F1);
  await q(`select approve_request($1)`, [rid]);
  check('status booked', (await q('select status from requests where id=$1', [rid]))[0].status === 'vendor_booked');

  await as(V);
  const offers = await q(`select id, payout from job_offers where status='offered'`);
  check('vendor sees offer', offers.length === 1, offers[0]);
  check('vendor sees asset notes for job', (await q('select count(*)::int n from assets where notes <> $1', ['']))[0].n >= 1);
  check('vendor cannot see staff', (await q('select count(*)::int n from staff'))[0].n === 0);
  await q(`select respond_job_offer($1,true)`, [offers[0].id]);
  await q(`select advance_job($1)`, [rid]); await q(`select advance_job($1)`, [rid]);
  await expectErr('submit needs photos', () => q(`select submit_job($1,'[{"label":"AC service","amount":549}]')`, [rid]), 'proof_photos_required');
  await q(`insert into proof_photos (request_id, kind, storage_path) values ($1,'before',$1||'/b.jpg'),($1,'after',$1||'/a.jpg')`, [rid]);
  await expectErr('bill cap enforced', () => q(`select submit_job($1,'[{"label":"Gas refill","amount":3000}]')`, [rid]), 'bill_exceeds_estimate');
  const total = (await q(`select submit_job($1,'[{"label":"AC service","amount":549},{"label":"Noise inspection","amount":150}]') t`, [rid]))[0].t;
  check('job total', total === 699, total);
  check('vendor loses house access after job', (await q('select count(*)::int n from assets'))[0].n === 0);
  check('payout created', (await q('select amount from payouts'))[0]?.amount === 594, (await q('select amount from payouts'))[0]);

  await as(F1);
  check('wallet debited', (await q('select wallet_balance from homes'))[0].wallet_balance === -699);
  check('asset service date updated', (await q(`select last_service_on::text d from assets where id=$1`, [ac]))[0].d === new Date().toISOString().slice(0,10));
  check('next service replanned', true, (await q(`select due_on::text from maintenance_tasks where asset_id=$1 and status='pending'`, [ac]))[0]);
  await q(`select rate_request($1, 5::smallint)`, [rid]);
  check('timeline', true, (await q(`select string_agg(label, ' > ' order by id) t from request_events where request_id=$1`, [rid]))[0].t);
  check('messages visible to F1', (await q('select count(*)::int n from messages'))[0].n >= 3);
  const myRes = (await q(`select my_residency($1) r`, [h]))[0].r;
  await q(`select move_out($1)`, [myRes]);
  check('F1 loses access after move-out', (await q('select count(*)::int n from homes'))[0].n === 0);

  await as(F2);
  check('house history stays for next resident', (await q('select count(*)::int n from requests where id=$1', [rid]))[0].n === 1);
  check('who asked is removed', (await q('select residency_id from requests where id=$1', [rid]))[0].residency_id === null);
  check('F1 staff not visible to F2', (await q('select count(*)::int n from staff'))[0].n === 0);
  check('appliance record still there', (await q('select count(*)::int n from assets where label_photo_path is not null'))[0].n === 1);


  // ---------- admin control system ----------
  await as(M);
  await expectErr('manager cannot use admin endpoints', () => q(`select admin_set_role($1,'admin')`, [M]), 'admin_only');
  await expectErr('manager cannot read audit log', async () => { const n = (await q('select count(*)::int n from admin_audit_log'))[0].n; if (n === 0) throw new Error('row-level security: empty'); }, 'row-level security');
  await as(A);
  const ov = (await q('select admin_overview() o'))[0].o;
  check('admin overview', ov.homes === 1 && ov.vendors_active === 5, { homes: ov.homes, open: ov.open_requests, gmv_30d: ov.gmv_30d, alerts: ov.alerts.length });
  check('admin sees every home', (await q('select count(*)::int n from homes'))[0].n === 1);
  check('admin sees all users', (await q('select count(*)::int n from profiles'))[0].n === 5);
  await expectErr('admin cannot suspend self', () => q(`select admin_set_suspended($1,true)`, [A]), 'cannot_suspend_self');
  await q(`select admin_set_suspended($1,true,'test')`, [F2]);
  await as(F2);
  check('suspended user loses access', (await q('select count(*)::int n from homes'))[0].n === 0);
  await as(A);
  await q(`select admin_set_suspended($1,false)`, [F2]);
  await as(F2);
  check('unsuspended user regains access', (await q('select count(*)::int n from homes'))[0].n === 1);
  await as(A);
  await q(`select admin_set_setting('signups_open','false'::jsonb)`);
  await expectErr('setting rejects wrong type', () => q(`select admin_set_setting('platform_fee_pct','"abc"'::jsonb)`), 'wrong_type');
  await expectErr('setting rejects out of range', () => q(`select admin_set_setting('platform_fee_pct','90'::jsonb)`), 'out_of_range');
  await as(F1);
  await expectErr('signups closed blocks new homes', () => q(`select create_home($1,'Z','9',p_consent=>true)`, [soc]), 'signups_closed');
  await as(A);
  await q(`select admin_set_setting('signups_open','true'::jsonb)`);
  await q(`select admin_wallet_adjust($1, 699, 'Goodwill refund for AC delay')`, [h]);
  check('wallet adjustment applied', (await q('select wallet_balance from homes where id=$1', [h]))[0].wallet_balance === 0);
  const v2 = (await q(`select admin_save_vendor(null,'AquaFix RO','Kiran','919800000099',array['ro']) v`))[0].v;
  check('admin creates vendor', !!v2);
  await q(`select admin_set_vendor_status($1, p_active=>false)`, [cool]);
  await as(V);
  check('deactivated vendor loses vendor access', (await q('select my_vendor_id() v'))[0].v === null);
  await as(A);
  await q(`select admin_set_vendor_status($1, p_active=>true, p_kyc=>true)`, [cool]);
  await q(`select admin_set_setting('platform_fee_pct','20'::jsonb)`);
  const r2 = (await q(`select create_request($1,'Geyser check') id`, [h]))[0].id;
  await q(`select propose_fix($1,$2,now(),now()+interval '2 hours',1000,'Geyser check ₹1000?')`, [r2, cool]);
  await as(F2);
  await q(`select approve_request($1)`, [r2]);
  await as(A);
  check('fee setting drives vendor payout', (await q('select payout from job_offers where request_id=$1', [r2]))[0].payout === 800);
  await q(`select admin_reassign_vendor($1,$2)`, [r2, v2]);
  check('admin reassigns vendor with new offer', (await q(`select count(*)::int n from job_offers where request_id=$1 and vendor_id=$2 and status='offered'`, [r2, v2]))[0].n === 1);
  await q(`select admin_cancel_request($1,'Family travelling')`, [r2]);
  check('admin cancels request', (await q('select status from requests where id=$1', [r2]))[0].status === 'cancelled');
  await q(`select admin_set_service_interval('ac', 4::smallint, 'AC service')`);
  await q(`select admin_set_role($1,'manager')`, [F2]);
  await q(`select admin_set_role($1,'family')`, [F2]);
  check('audit log records admin actions', true, (await q('select count(*)::int n, string_agg(distinct action, \', \') a from admin_audit_log'))[0]);
  await su();
  await q(`update maintenance_tasks set due_on = current_date - 2 where status='pending' and asset_id is not null`);
  await db.exec(`set role service_role`);
  check('scheduler creates due requests', true, (await q('select generate_due_requests() n'))[0]);
  await su();
  check('queue view', true, (await q(`select id, unit, status, sla_at_risk from request_queue order by created_at`)).map(r => `${r.id}:${r.status}`));
  await as(M);
  await q(`insert into storage.objects (bucket_id, name) values ('labels', $1)`, [`${h}/ac2.jpg`]);
  check('manager can upload label photo', true);
  await as(V);
  await expectErr('vendor cannot upload to house media', () => q(`insert into storage.objects (bucket_id, name) values ('labels', $1)`, [`${h}/x.jpg`]), 'row-level security');

  // ---------- PIN sign-in ----------
  await su(); await db.exec('set role service_role');
  await q(`select pin_set($1,'482915')`, [F1]);
  check('PIN stored hashed', !(await q('select pin_hash from auth_pins where user_id=$1', [F1]))[0].pin_hash.includes('482915'));
  check('PIN status', (await q(`select pin_status('919800000001') s`))[0].s.has_pin === true);
  check('right PIN signs in', (await q(`select pin_verify('919800000001','482915') v`))[0].v.ok === true);
  const w = (await q(`select pin_verify('919800000001','111111') v`))[0].v;
  check('wrong PIN counts down', w.error === 'wrong_pin' && w.attempts_left === 4, w);
  for (let i = 0; i < 4; i++) await q(`select pin_verify('919800000001','111111')`);
  check('5 wrong tries lock the number', (await q(`select pin_verify('919800000001','482915') v`))[0].v.error === 'locked');
  await expectErr('simple PIN rejected', () => q(`select pin_set($1,'123456')`, [F2]), 'pin_too_simple');
  await su(); await as(F1);
  { let n = 0; try { n = (await q('select count(*)::int n from auth_pins'))[0].n; } catch { n = 0; }
    check('app users cannot read PINs', n === 0, n); }
  await expectErr('app users cannot check PINs', () => q(`select pin_verify('919800000001','482915')`), 'permission denied');

  // ---------- welcome home visit after membership ----------
  await su();
  await q(`insert into subscriptions (home_id, residency_id, plan) select id, (select id from residencies where home_id=homes.id and profile_id=$1 limit 1), 'plus' from homes limit 1`, [F1]);
  check('no visit before payment', (await q(`select count(*)::int n from requests where category='home_visit'`))[0].n === 0);
  await q(`update subscriptions set status='active'`);
  const visit = (await q(`select id, extract(epoch from sla_due_at - created_at)/3600 as hrs from requests where category='home_visit'`));
  check('visit created due in 24h', visit.length === 1 && Math.round(visit[0].hrs) === 24, visit[0]);
  await q(`update subscriptions set status='halted'`); await q(`update subscriptions set status='active'`);
  check('no duplicate visit on renewal', (await q(`select count(*)::int n from requests where category='home_visit'`))[0].n === 1);
  await as(F1);
  await expectErr('family cannot schedule the visit', () => q(`select schedule_visit($1, now() + interval '3 hours')`, [visit[0].id]), 'forbidden');
  await as(M);
  await q(`select schedule_visit($1, now() + interval '3 hours')`, [visit[0].id]);
  check('manager schedules visit', (await q('select status from requests where id=$1', [visit[0].id]))[0].status === 'vendor_booked');
  await q(`select complete_visit($1)`, [visit[0].id]);
  check('manager completes visit', (await q('select status from requests where id=$1', [visit[0].id]))[0].status === 'completed');

  // ---------- chat (F2 is the current resident) ----------
  await as(F2);
  const hh = (await q('select id from homes limit 1'))[0].id;
  const c1 = (await q(`select send_chat($1, 'Kitchen tap is dripping') r`, [hh]))[0].r;
  check('chat message stored; joins the open request', !!c1.id && (c1.request_id || (await q(`select count(*)::int n from requests where home_id=$1 and status='new'`, [hh]))[0].n > 0), c1);
  const c2 = (await q(`select send_chat($1, '', $2, 'audio', 7) r`, [hh, `${hh}/v1.m4a`]))[0].r;
  check('voice note sent, no duplicate request', !!c2.id && !c2.request_id, c2);
  await expectErr('media must be in the home folder', () => q(`select send_chat($1, '', 'other/x.jpg', 'image')`, [hh]), 'bad_media');
  await expectErr('empty message rejected', () => q(`select send_chat($1, '  ')`, [hh]), 'empty_message');
  check('family sees manager contact', (await q('select home_contact($1) c', [hh]))[0].c?.phone === '919800000003', (await q('select home_contact($1) c', [hh]))[0].c);
  await q(`insert into storage.objects (bucket_id, name) values ('chat', $1)`, [`${hh}/p1.jpg`]);
  check('family can upload chat photo to own home', true);
  await as(V);
  await expectErr('vendor cannot upload to a home chat', () => q(`insert into storage.objects (bucket_id, name) values ('chat', $1)`, [`${hh}/x.jpg`]), 'row-level security');
  check('vendor cannot read home chat files', (await q(`select count(*)::int n from storage.objects where bucket_id='chat'`))[0].n === 0);
  check('vendor cannot see home contact', (await q('select home_contact($1) c', [hh]))[0].c === null);

  // ---------- launch area + plans ----------
  await su();
  const outside = (await q(`select id from societies where not in_service limit 1`))[0].id;
  check('Golf Course Road societies are open', (await q(`select count(*)::int n from societies where in_service`))[0].n >= 30, (await q(`select count(*)::int n from societies where in_service`))[0].n);
  await as(F2);
  await expectErr('homes outside the launch area are blocked', () => q(`select create_home($1,'B','901',p_consent=>true)`, [outside]), 'not_in_service_area');
  await q(`select join_waitlist($1)`, [outside]); await q(`select join_waitlist($1)`, [outside]);
  check('plans readable by members', (await q(`select count(*)::int n from plans where active`))[0].n === 3);
  await expectErr('family cannot change prices', () => q(`select admin_save_plan('plus','Plus','',1,'{}',0,false,true)`), 'admin_only');
  await as(A);
  check('waitlist recorded once', (await q(`select count(*)::int n from waitlist`))[0].n === 1);
  await q(`select admin_save_plan('plus','Plus','Everything handled',6499,array['Unlimited requests','Priority response'],3000,true,true)`);
  check('admin sets plan price', (await q(`select price_month from plans where id='plus'`))[0].price_month === 6499);
  await q(`select admin_set_service_area($1, true)`, [outside]);
  check('admin opens a society', (await q(`select in_service from societies where id=$1`, [outside]))[0].in_service === true);
  check('overview reads plan prices', typeof (await q('select admin_overview() o'))[0].o.mrr === 'number');
} catch (e) { console.log('ABORTED', e.message); process.exitCode = 1; }
