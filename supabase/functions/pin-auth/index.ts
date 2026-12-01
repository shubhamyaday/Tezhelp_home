// POST /functions/v1/pin-auth   (public; verify_jwt = false)
//   { action: 'status',  phone }                    -> { has_account, has_pin }
//   { action: 'sign_in', phone, pin }               -> { email, token_hash }  (client calls auth.verifyOtp)
//   { action: 'sign_up', phone, pin, full_name }    -> { email, token_hash }  (new family, or a number with no PIN yet)
//   { action: 'change_pin', pin, new_pin }          (signed in)
// The PIN is checked in Postgres (bcrypt, 5 tries then 15-min lock). On success we mint a
// single-use magic-link token for the user's internal email; nothing is ever emailed.
import { admin, caller, HttpError, json, readJson, serve } from '../_shared/core.ts';

type Body =
  | { action: 'status'; phone: string }
  | { action: 'sign_in'; phone: string; pin: string }
  | { action: 'sign_up'; phone: string; pin: string; full_name?: string }
  | { action: 'change_pin'; pin: string; new_pin: string };

export const normPhone = (p: string) => {
  const d = (p ?? '').replace(/\D/g, '');
  return d.length === 10 ? `91${d}` : d;
};
const loginEmail = (phone: string) => `u${phone}@users.tezhelp.com`;

async function issueToken(userId: string, phone: string) {
  const db = admin();
  const { data: u, error } = await db.auth.admin.getUserById(userId);
  if (error || !u.user) throw new HttpError(400, 'no_account');
  if (u.user.banned_until && new Date(u.user.banned_until) > new Date()) throw new HttpError(403, 'account_suspended');
  let email = u.user.email;
  if (!email) {
    email = loginEmail(phone);
    const { error: e } = await db.auth.admin.updateUserById(userId, { email, email_confirm: true });
    if (e) throw new HttpError(500, e.message);
  }
  const { data: link, error: le } = await db.auth.admin.generateLink({ type: 'magiclink', email });
  if (le || !link?.properties?.hashed_token) throw new HttpError(500, le?.message ?? 'token_failed');
  return { email, token_hash: link.properties.hashed_token };
}

serve(async (req) => {
  const body = await readJson<Body>(req);
  const db = admin();

  if (body.action === 'change_pin') {
    const me = await caller(req);
    const { data: p } = await db.from('profiles').select('phone').eq('id', me.id).single();
    const { data: v } = await db.rpc('pin_verify', { p_phone: p?.phone ?? '', p_pin: body.pin });
    if (!v?.ok) throw new HttpError(400, v?.error ?? 'wrong_pin');
    const { error } = await db.rpc('pin_set', { p_user: me.id, p_pin: body.new_pin });
    if (error) throw new HttpError(400, error.message);
    return json({ ok: true });
  }

  const phone = normPhone(body.phone);
  if (!/^91[6-9]\d{9}$/.test(phone)) throw new HttpError(400, 'invalid_phone');

  if (body.action === 'status') {
    const { data, error } = await db.rpc('pin_status', { p_phone: phone });
    if (error) throw new HttpError(500, error.message);
    return json(data);
  }

  if (body.action === 'sign_in') {
    const { data: v, error } = await db.rpc('pin_verify', { p_phone: phone, p_pin: body.pin });
    if (error) throw new HttpError(500, error.message);
    if (!v.ok) return json(v, v.error === 'locked' ? 429 : 401);
    return json(await issueToken(v.user_id, phone));
  }

  if (body.action === 'sign_up') {
    const { data: st } = await db.rpc('pin_status', { p_phone: phone });
    if (st?.has_pin) throw new HttpError(409, 'already_registered');
    const name = (body.full_name ?? '').trim().slice(0, 80);
    let userId: string;
    const { data: existing } = await db.from('profiles').select('id').eq('phone', phone).maybeSingle();
    if (existing) userId = existing.id;  // invited or PIN reset by an admin: they now choose a PIN
    else {
      const { data, error } = await db.auth.admin.createUser({
        phone, phone_confirm: true, email: loginEmail(phone), email_confirm: true,
        user_metadata: { full_name: name },
      });
      if (error || !data.user) throw new HttpError(400, error?.message ?? 'create_failed');
      userId = data.user.id;
    }
    const { error } = await db.rpc('pin_set', { p_user: userId, p_pin: body.pin });
    if (error) {
      if (!existing) await db.auth.admin.deleteUser(userId);
      throw new HttpError(400, error.message);
    }
    if (name) await db.from('profiles').update({ full_name: name }).eq('id', userId).eq('full_name', '');
    return json(await issueToken(userId, phone));
  }

  throw new HttpError(400, 'unknown_action');
});
