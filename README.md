# TezHelp: family, manager and vendor apps + backend

One Expo (React Native + TypeScript) codebase for iOS, Android and web, and a Supabase
backend with every endpoint the three apps need. Matches the TezHelp Concierge MVP design canvas.

| App | Routes | Best on |
|---|---|---|
| Family | `/sign-in` → `/family/setup` (first time) → tabs: Home, Requests, Message Priya, Account | Phone |
| Manager | `/manager` queue · `/manager/homes` · `/manager/home/[id]` · `/manager/audit/[id]` | Laptop (responsive) |
| Vendor | `/vendor` jobs · `/vendor/job/[id]` | Phone (EN / हिं) |
| Admin | `/admin` overview · users · homes · requests · vendors · payments · controls · audit | Laptop (responsive) |

## Two modes

- **Demo** (no env vars): sample data in memory. `/` shows a launcher for all three apps.
  Sign in with any number and any 6-digit code. A number ending in `0000` acts as a new family, so you see home setup.
- **Live** (env vars set): real phone OTP, data, realtime, AI, WhatsApp and payments.
  Each person lands in the app for their role.

```bash
npm install
npm run web            # or: npx expo start  (Expo Go on a phone)
npm run typecheck
npm run test:db        # runs migrations + 58-check end-to-end test on embedded Postgres
npm run build:web      # static build in dist/ (host the manager console anywhere)
```

## The home profile: the house remembers, people come and go

- **House layer** (kept with the address forever): `homes`, `rooms`, `assets`, `house_systems`,
  `known_issues`, `maintenance_tasks`, and the work history in `requests`.
- **People layer** (belongs to a stay, leaves with it): `residencies`, `staff`, `bills`, `documents`, `preferences`.
- Families start the profile in about 5 minutes (`create_home`, rooms, the "what's in your home" checklist, audit booking).
  The manager completes it on the audit: snap a label → `read-label` (AI) → confirm → `assets`.
  Every finished job updates service dates and the maintenance plan automatically.
- **Move-out** (`move_out`): the stay ends, the people layer is archived, and the house history stays de-identified.
  The next resident claims the home (`claim_home` → `verify_residency`) and starts with the full record.
- **Completeness score** (0–100) is recalculated by triggers on every change.

## Admin console (`/admin`, admin role only)

The control system for the whole platform. Every action is checked in the database
(`admin_*` functions refuse non-admins) and written to an append-only audit log.

| Section | What admins can do |
| --- | --- |
| Overview | MRR, job value, open requests and SLA breaches, completeness, payouts owed; requests by status; alerts (SLA, failed payouts, low-rated vendors, home claims, negative wallets) |
| Users & roles | Search everyone; invite by phone with a role; change role; rename; suspend (signs them out and cuts all data access) or restore |
| Homes & societies | All homes, least complete first; reassign manager; credit/debit wallet with a reason; add and edit societies; verify or reject home claims |
| Requests | Filter by status; see SLA time left; reassign vendor (sends a fresh offer); cancel with a reason |
| Vendors | Add and edit; link their login by phone; KYC verified and active switches (inactive = no offers, no app access) |
| Payments | MRR, money owed to vendors, halted plans; retry failed payouts or mark paid; subscriptions; wallet ledger |
| Controls | Switches: new sign-ups, WhatsApp auto-requests, AI auto-triage, auto payouts. Numbers: platform fee %, bill cap %, offer expiry, SLA hours. Announcement banner shown in every app. Maintenance intervals per appliance type |
| Audit log | Who did what, when, from → to; searchable |

Controls take effect immediately: the fee sets each vendor payout, the bill cap is enforced in
`submit_job`, SLA hours set request deadlines, and the switches gate sign-up, WhatsApp, AI triage and payouts.

## Backend layout

```
supabase/
  migrations/   schema · row-level security · RPC endpoints · storage + realtime · admin
  functions/    ai-triage · read-label · whatsapp-webhook · notify · payments ·
                razorpay-webhook · scheduler · account · admin-users   (+ _shared helpers)
  ops/setup_jobs.sql   hourly cron + notification triggers (run once per environment)
  seed.sql      pilot society + vendors
  config.toml
docs/openapi.yaml      all 101 operations (Auth, REST, RPC, Admin, Storage, Functions, Webhooks)
```

**Request lifecycle:** `create_request` (app or WhatsApp) → `ai-triage` → `propose_fix` (manager) →
`approve_request` (family, within approval limit) → `respond_job_offer` → `advance_job` ×2 →
proof photos → `submit_job` (wallet charged, payout queued, asset serviced, plan updated) → `rate_request`.

**Verified here:** the migrations ran on Postgres (PGlite), followed by an end-to-end test of 58 checks:
the lifecycle above, home setup, claim/verify, move-out, the scheduler, and permission rules
(for example, a family can't see another family's staff, and a vendor loses house access after the job). Edge Functions pass `deno check`, and the app passes `tsc --strict`
and a browser smoke test of every app in demo mode. Not yet run against live Meta, Razorpay or Anthropic accounts.

## Deploy (about half a day)

1. **Supabase:** create a project in the Mumbai region (ap-south-1). Then:
   ```bash
   npx supabase link --project-ref <ref>
   npx supabase db push                 # migrations
   psql "$DB_URL" -f supabase/seed.sql
   npx supabase secrets set --env-file supabase/.env   # see .env.example
   npx supabase functions deploy
   ```
   Enable the `pg_cron` and `pg_net` extensions, then run `supabase/ops/setup_jobs.sql` with your values.
2. **Phone OTP:** Auth › Providers › Phone. Use an Indian SMS route (MSG91 via the Send SMS hook,
   or Twilio Verify) with a DLT-registered template.
3. **First admin:** sign in once with your number, then run
   `update profiles set role = 'admin' where phone = '91XXXXXXXXXX';`.
   From then on, invite managers, vendors and other admins from Admin › Users.
4. **WhatsApp:** in Meta for Developers, create a WhatsApp Business app and add your number.
   Set the webhook to `https://<ref>.supabase.co/functions/v1/whatsapp-webhook` with your verify token,
   and subscribe to `messages`. Get message templates approved for anything sent more than 24 hours after the customer's last message.
5. **Razorpay:** create the 3 plans, then add a webhook to `/functions/v1/razorpay-webhook` for
   `payment_link.paid`, `payment.captured`, `subscription.*` and `payout.*`. RazorpayX is optional, for automatic vendor payouts.
6. **App:** put the two `EXPO_PUBLIC_…` values in `.env`. Then run
   `npx eas-cli@latest build -p android` (and `-p ios`) and `npx eas-cli@latest submit`.
   The manager console is `npm run build:web` on any static host.
