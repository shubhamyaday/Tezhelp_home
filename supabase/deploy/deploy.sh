#!/usr/bin/env bash
# TezHelp → your Supabase project. Run from the project root on your own computer.
# Needs: Node 18+, a Supabase project (Mumbai region), and supabase/.env filled from .env.example.
set -euo pipefail
REF="${1:?Usage: ./supabase/deploy/deploy.sh <project-ref>}"

npx supabase@latest login                       # opens the browser once
npx supabase@latest link --project-ref "$REF"   # asks for the database password
npx supabase@latest db push                     # applies supabase/migrations in order
npx supabase@latest db execute --file supabase/seed.sql 2>/dev/null || echo "Run supabase/seed.sql in the SQL Editor if this CLI version has no 'db execute'."
npx supabase@latest secrets set --env-file supabase/.env
npx supabase@latest functions deploy            # all 9 Edge Functions (+ config.toml JWT settings)

cat <<NEXT

Done. Remaining one-time steps in the Supabase dashboard:
 1. Database › Extensions: enable pg_cron and pg_net, then run supabase/ops/setup_jobs.sql
    (replace <PROJECT_REF> with $REF and <INTERNAL_WEBHOOK_SECRET> with the value in supabase/.env).
 2. Authentication › Providers › Phone: turn on and connect your SMS provider.
 3. Sign in to the app once with your number, then in the SQL Editor:
      update profiles set role = 'admin' where phone = '91XXXXXXXXXX';
 4. In the app's .env set:
      EXPO_PUBLIC_SUPABASE_URL=https://$REF.supabase.co
      EXPO_PUBLIC_SUPABASE_ANON_KEY=<Project Settings › API › anon key>
NEXT
