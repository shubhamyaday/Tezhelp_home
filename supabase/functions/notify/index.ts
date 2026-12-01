// POST /functions/v1/notify   (Database Webhook, header x-webhook-secret)
// Configure in Supabase › Database › Webhooks:
//   messages  INSERT  → manager/system messages go out on WhatsApp + push to residents
//   requests  UPDATE  → status changes push to the family, offers push to the vendor
import { admin, json, readJson, requireInternal, serve } from '../_shared/core.ts';
import { pushToTokens, sendWhatsAppText } from '../_shared/integrations.ts';

interface Hook {
  type: 'INSERT' | 'UPDATE' | 'DELETE';
  table: string;
  record: Record<string, any>;
  old_record: Record<string, any> | null;
}

const STATUS_TEXT: Record<string, string> = {
  awaiting_approval: 'A fix is ready for your approval',
  vendor_booked: 'Vendor booked',
  in_progress: 'Work has started',
  completed: 'Done: photos and bill are in the app',
};

serve(async (req) => {
  requireInternal(req);
  const hook = await readJson<Hook>(req);
  const db = admin();

  const residents = async (homeId: string) => {
    const { data } = await db.from('residencies').select('profiles(phone, expo_push_token)')
      .eq('home_id', homeId).is('ended_on', null).not('verified_at', 'is', null);
    return (data ?? []).map((r: any) => r.profiles).filter(Boolean) as { phone: string | null; expo_push_token: string | null }[];
  };

  if (hook.table === 'messages' && hook.type === 'INSERT' && hook.record.from_role !== 'family') {
    const people = await residents(hook.record.home_id);
    for (const p of people) if (p.phone) await sendWhatsAppText(p.phone, hook.record.body);
    await pushToTokens(people.map((p) => p.expo_push_token!).filter(Boolean), 'Your home manager', hook.record.body, { home_id: hook.record.home_id });
  }

  if (hook.table === 'requests' && hook.type === 'UPDATE') {
    const r = hook.record;
    if (r.status !== hook.old_record?.status && STATUS_TEXT[r.status]) {
      const people = await residents(r.home_id);
      await pushToTokens(people.map((p) => p.expo_push_token!).filter(Boolean), r.title, STATUS_TEXT[r.status], { request_id: r.id });
    }
    if (r.job_step === 'offered' && hook.old_record?.job_step !== 'offered' && r.vendor_id) {
      const { data: v } = await db.from('vendors').select('phone, profiles(expo_push_token)').eq('id', r.vendor_id).single();
      const token = (v as any)?.profiles?.expo_push_token;
      if (token) await pushToTokens([token], 'New job offer', r.title, { request_id: r.id });
      else if (v?.phone) await sendWhatsAppText(v.phone, `New TezHelp job: ${r.title}. Open the vendor app to accept.`);
    }
  }
  return json({ ok: true });
});
