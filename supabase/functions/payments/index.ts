// POST /functions/v1/payments  { action: 'wallet_topup', home_id, amount }
//                              { action: 'subscribe', home_id, plan }
// Returns a Razorpay URL the app opens in the browser. Money only moves when
// razorpay-webhook confirms it.
import { admin, caller, env, HttpError, json, readJson, serve } from '../_shared/core.ts';
import { razorpay } from '../_shared/integrations.ts';

type Body =
  | { action: 'wallet_topup'; home_id: string; amount: number }
  | { action: 'subscribe'; home_id: string; plan: 'essential' | 'plus' | 'family_office' };

/** Razorpay plans can't change price, so a new one is created whenever the admin changes the price. */
async function razorpayPlanFor(planId: string): Promise<string> {
  const db = admin();
  const { data: p } = await db.from('plans').select('*').eq('id', planId).eq('active', true).maybeSingle();
  if (!p) throw new HttpError(400, 'plan_not_available');
  if (p.razorpay_plan_id && p.razorpay_price === p.price_month) return p.razorpay_plan_id;
  const created = await razorpay<{ id: string }>('/plans', {
    period: 'monthly', interval: 1,
    item: { name: `TezHelp ${p.name}`, amount: p.price_month * 100, currency: 'INR', description: p.tagline || p.name },
  });
  await db.from('plans').update({ razorpay_plan_id: created.id, razorpay_price: p.price_month }).eq('id', planId);
  return created.id;
}

serve(async (req) => {
  const body = await readJson<Body>(req);
  const me = await caller(req);
  const { data: residency } = await me.db.rpc('my_residency', { h: body.home_id });
  if (!residency) throw new HttpError(403, 'forbidden');

  if (body.action === 'wallet_topup') {
    const amount = Math.round(Number(body.amount));
    if (!(amount >= 100 && amount <= 100000)) throw new HttpError(400, 'amount_out_of_range');
    // Payment Link: opens in the browser, works in Expo Go and on the web without a native SDK
    const link = await razorpay<{ id: string; short_url: string }>('/payment_links', {
      amount: amount * 100,
      currency: 'INR',
      description: 'TezHelp wallet top-up',
      reference_id: `w_${body.home_id.slice(0, 8)}_${Date.now()}`,
      notes: { kind: 'wallet', home_id: body.home_id, profile_id: me.id },
      callback_url: `${env('APP_URL', 'https://app.tezhelp.in')}/family/account`,
      callback_method: 'get',
    });
    return json({ payment_link_id: link.id, short_url: link.short_url });
  }

  if (body.action === 'subscribe') {
    const planId = await razorpayPlanFor(body.plan);
    const sub = await razorpay<{ id: string; short_url: string }>('/subscriptions', {
      plan_id: planId,
      total_count: 120,
      customer_notify: 1,
      notes: { home_id: body.home_id, plan: body.plan, residency_id: residency },
    });
    await admin().from('subscriptions').insert({
      home_id: body.home_id, residency_id: residency, plan: body.plan, status: 'created', razorpay_subscription_id: sub.id,
    });
    return json({ key_id: env('RAZORPAY_KEY_ID'), subscription_id: sub.id, short_url: sub.short_url });
  }

  throw new HttpError(400, 'unknown_action');
});
