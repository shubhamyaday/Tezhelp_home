// POST /functions/v1/scheduler   (cron, header x-webhook-secret)
// Schedule hourly with pg_cron + pg_net (see README). Each run:
//  1. turns maintenance due within 7 days into requests (house layer at work)
//  2. expires unanswered vendor offers and puts the request back in the queue
//  3. sends vendor payouts for completed jobs via RazorpayX
import { admin, env, getSetting, json, requireInternal, serve } from '../_shared/core.ts';
import { razorpay } from '../_shared/integrations.ts';

serve(async (req) => {
  requireInternal(req);
  const db = admin();

  const { data: dueCreated } = await db.rpc('generate_due_requests');

  const { data: expired } = await db.from('job_offers').update({ status: 'expired' })
    .eq('status', 'offered').lt('expires_at', new Date().toISOString()).select('request_id');
  for (const o of expired ?? []) {
    await db.from('requests').update({ vendor_id: null, job_step: null, status: 'new' }).eq('id', o.request_id).eq('job_step', 'offered');
    await db.from('request_events').insert({ request_id: o.request_id, label: 'Vendor offer expired, back to manager' });
  }

  let paid = 0;
  if (Deno.env.get('RAZORPAYX_ACCOUNT_NUMBER') && (await getSetting('auto_payouts', true))) {
    const { data: pending } = await db.from('payouts').select('id, amount, request_id, vendors(razorpay_fund_account_id)').eq('status', 'pending').limit(50);
    for (const p of pending ?? []) {
      const fa = (p as any).vendors?.razorpay_fund_account_id;
      if (!fa) continue;
      try {
        const po = await razorpay<{ id: string }>('/payouts', {
          account_number: env('RAZORPAYX_ACCOUNT_NUMBER'),
          fund_account_id: fa,
          amount: p.amount * 100,
          currency: 'INR',
          mode: 'UPI',
          purpose: 'vendor bill',
          reference_id: p.request_id,
          queue_if_low_balance: true,
        });
        await db.from('payouts').update({ status: 'processing', razorpayx_payout_id: po.id }).eq('id', p.id);
        paid++;
      } catch (e) {
        console.error('payout_failed', p.id, e);
      }
    }
  }

  return json({ due_requests_created: dueCreated ?? 0, offers_expired: expired?.length ?? 0, payouts_sent: paid });
});
