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
