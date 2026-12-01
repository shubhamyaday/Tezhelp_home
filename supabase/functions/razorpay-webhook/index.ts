// POST /functions/v1/razorpay-webhook   (Razorpay + RazorpayX webhooks, signed)
// Events: payment_link.paid, payment.captured, subscription.activated|charged|halted|cancelled|completed,
//         payout.processed|failed|reversed
import { admin, env, hmacHex, HttpError, json, safeEqual, serve } from '../_shared/core.ts';

serve(async (req) => {
  const raw = await req.text();
  const sig = req.headers.get('x-razorpay-signature') ?? '';
  if (!safeEqual(sig, await hmacHex(env('RAZORPAY_WEBHOOK_SECRET'), raw))) throw new HttpError(401, 'bad_signature');

  const evt = JSON.parse(raw);
  const db = admin();
  const type: string = evt.event;

  if (type === 'payment_link.paid' || type === 'payment.captured') {
    const p = evt.payload.payment.entity;
    const notes = evt.payload.payment_link?.entity?.notes ?? p.notes;
    if (notes?.kind === 'wallet' && notes?.home_id) {
      // unique razorpay_payment_id makes retries harmless
      await db.from('wallet_ledger').insert({
        home_id: notes.home_id, amount: Math.round(p.amount / 100), reason: 'Wallet top-up', razorpay_payment_id: p.id,
      });
    }
  }

  if (type.startsWith('subscription.')) {
    const s = evt.payload.subscription.entity;
    const status = ({ activated: 'active', charged: 'active', halted: 'halted', cancelled: 'cancelled', completed: 'completed' } as Record<string, string>)[type.split('.')[1]];
    if (status) {
      const { data: row } = await db.from('subscriptions').update({
        status, current_period_end: s.current_end ? new Date(s.current_end * 1000).toISOString() : null,
      }).eq('razorpay_subscription_id', s.id).select('home_id, plan').single();
      if (row) await db.from('homes').update({ plan: status === 'active' ? row.plan : null }).eq('id', row.home_id);
    }
  }

  if (type.startsWith('payout.')) {
    const po = evt.payload.payout.entity;
    const status = type === 'payout.processed' ? 'paid' : type === 'payout.failed' || type === 'payout.reversed' ? 'failed' : null;
    if (status) await db.from('payouts').update({ status }).eq('razorpayx_payout_id', po.id);
  }

  return json({ ok: true });
});
