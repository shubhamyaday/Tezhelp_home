// POST /functions/v1/admin-users   (admins only)
//   { action: 'invite', phone, full_name, role, pin }   create a login (any role) with a starting 6-digit PIN
//   { action: 'reset_pin', user_id, pin }                set a new temporary PIN (forgot PIN)
//   { action: 'suspend', user_id, reason }               block sign-in + all data access
//   { action: 'unsuspend', user_id }
// Role changes and everything else go through the admin_* RPCs; this function exists
// for the parts that need Supabase Auth's admin API (service role).
import { admin, caller, HttpError, json, readJson, serve } from '../_shared/core.ts';

type Body =
  | { action: 'invite'; phone: string; full_name: string; role: 'family' | 'manager' | 'vendor' | 'admin'; pin?: string }
  | { action: 'reset_pin'; user_id: string; pin: string }
  | { action: 'suspend'; user_id: string; reason?: string }
  | { action: 'unsuspend'; user_id: string };

const e164 = (p: string) => {
  const d = p.replace(/\D/g, '');
  return d.length === 10 ? `91${d}` : d;
};

serve(async (req) => {
  const me = await caller(req);
  const { data: ok } = await me.db.rpc('is_admin');
  if (!ok) throw new HttpError(403, 'admin_only');
  const body = await readJson<Body>(req);
  const db = admin();

  if (body.action === 'invite') {
    const phone = e164(body.phone);
    if (phone.length < 11) throw new HttpError(400, 'invalid_phone');
    let userId: string | undefined;
    const { data: existing } = await db.from('profiles').select('id').eq('phone', phone).maybeSingle();
    if (existing) userId = existing.id;
    else {
      const { data, error } = await db.auth.admin.createUser({
        phone, phone_confirm: true, email: `u${phone}@users.tezhelp.com`, email_confirm: true,
        user_metadata: { full_name: body.full_name },
      });
      if (error || !data.user) throw new HttpError(400, error?.message ?? 'create_failed');
      userId = data.user.id;
    }
    await db.from('profiles').update({ full_name: body.full_name }).eq('id', userId);
    const { error } = await me.db.rpc('admin_set_role', { p_user: userId, p_role: body.role });
    if (error) throw new HttpError(400, error.message);
    if (body.pin) {
      const { error: pe } = await db.rpc('pin_set', { p_user: userId, p_pin: body.pin });
      if (pe) throw new HttpError(400, pe.message);
    }
    await db.from('admin_audit_log').insert({ actor: me.id, action: 'invite_user', target_type: 'user', target_id: userId, details: { role: body.role } });
    return json({ user_id: userId, phone, role: body.role, existed: !!existing, pin_set: !!body.pin });
  }

  if (body.action === 'reset_pin') {
    const { error } = await db.rpc('pin_set', { p_user: body.user_id, p_pin: body.pin });
    if (error) throw new HttpError(400, error.message);
    await db.from('admin_audit_log').insert({ actor: me.id, action: 'reset_pin', target_type: 'user', target_id: body.user_id });
    return json({ ok: true });
  }

  if (body.action === 'suspend' || body.action === 'unsuspend') {
    const suspend = body.action === 'suspend';
    const { error } = await me.db.rpc('admin_set_suspended', {
      p_user: body.user_id, p_suspended: suspend, p_reason: suspend ? (body as { reason?: string }).reason ?? '' : '',
    });
    if (error) throw new HttpError(400, error.message);
    // also block sign-in and token refresh at the auth layer
    const { error: banError } = await db.auth.admin.updateUserById(body.user_id, { ban_duration: suspend ? '876000h' : 'none' });
    if (banError) console.error('ban_failed', banError.message);
    return json({ ok: true });
  }

  throw new HttpError(400, 'unknown_action');
});
