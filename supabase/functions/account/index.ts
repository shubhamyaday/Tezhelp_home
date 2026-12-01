// POST /functions/v1/account  { action: 'export' }                 DPDP: copy of my data
//                             { action: 'move_out', residency_id }  end a stay, keep the house record
//                             { action: 'delete' }                  DPDP: erase my account
import { admin, caller, HttpError, json, readJson, serve } from '../_shared/core.ts';

type Body = { action: 'export' } | { action: 'move_out'; residency_id: string } | { action: 'delete' };

serve(async (req) => {
  const body = await readJson<Body>(req);
  const me = await caller(req);
  const db = admin();

  if (body.action === 'export') {
    const { data: residencies } = await db.from('residencies').select('*').eq('profile_id', me.id);
    const ids = (residencies ?? []).map((r) => r.id);
    const [profile, staff, bills, documents, preferences, requests, messages] = await Promise.all([
      db.from('profiles').select('*').eq('id', me.id).single(),
      db.from('staff').select('*').in('residency_id', ids),
      db.from('bills').select('*').in('residency_id', ids),
      db.from('documents').select('kind, title, expires_on, created_at').in('residency_id', ids),
      db.from('preferences').select('*').in('residency_id', ids),
      db.from('requests').select('id, title, status, created_at, completed_at').in('residency_id', ids),
      db.from('messages').select('body, created_at').eq('sender', me.id),
    ]);
    return json({
      exported_at: new Date().toISOString(),
      profile: profile.data, residencies, staff: staff.data, bills: bills.data, documents: documents.data,
      preferences: preferences.data, requests: requests.data, messages: messages.data,
    });
  }

  if (body.action === 'move_out') {
    const { error } = await me.db.rpc('move_out', { p_residency: body.residency_id });
    if (error) throw new HttpError(400, error.message);
    return json({ ok: true });
  }

  if (body.action === 'delete') {
    const { data: active } = await db.from('residencies').select('id').eq('profile_id', me.id).is('ended_on', null);
    for (const r of active ?? []) await me.db.rpc('move_out', { p_residency: r.id });
    // people-layer rows cascade with the residency; house history stays, de-identified
    const { error } = await db.auth.admin.deleteUser(me.id);
    if (error) throw new HttpError(500, error.message);
    return json({ ok: true });
  }

  throw new HttpError(400, 'unknown_action');
});
