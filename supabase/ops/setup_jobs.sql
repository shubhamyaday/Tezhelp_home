-- Hourly scheduler + notification triggers (already applied to Project Tez).
-- The shared secret lives in Supabase Vault as 'internal_webhook_secret' and must equal the
-- INTERNAL_WEBHOOK_SECRET Edge Function secret. Create it once with:
--   select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'internal_webhook_secret');
--   select decrypted_secret from vault.decrypted_secrets where name = 'internal_webhook_secret';
-- then paste that value into Edge Functions › Secrets › INTERNAL_WEBHOOK_SECRET.
create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public._call_function(fn text, payload jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform net.http_post(
    url := 'https://<PROJECT_REF>.supabase.co/functions/v1/' || fn,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-webhook-secret', coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'internal_webhook_secret'), '')),
    body := payload);
end $$;
revoke execute on function public._call_function(text, jsonb) from public, anon, authenticated;

select cron.schedule('tezhelp-scheduler', '7 * * * *', $$ select public._call_function('scheduler', '{}'::jsonb); $$);

create or replace function public._notify_webhook() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public._call_function('notify', jsonb_build_object(
    'type', tg_op, 'table', tg_table_name, 'record', to_jsonb(new),
    'old_record', case when tg_op = 'UPDATE' then to_jsonb(old) end));
  return new;
end $$;
revoke execute on function public._notify_webhook() from public, anon, authenticated;

create trigger notify_messages after insert on public.messages
  for each row execute function public._notify_webhook();
create trigger notify_requests after update of status, job_step on public.requests
  for each row execute function public._notify_webhook();
