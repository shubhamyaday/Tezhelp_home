// POST /functions/v1/payments  { action: 'wallet_topup', home_id, amount }
//                              { action: 'subscribe', home_id, plan }
// Returns a Razorpay URL the app opens in the browser. Money only moves when
// razorpay-webhook confirms it.
import { admin, caller, env, HttpError, json, readJson, serve } from '../_shared/core.ts';
import { razorpay } from '../_shared/integrations.ts';

type Body =
  | { action: 'wallet_topup'; home_id: string; amount: number }
  | { action: 'subscribe'; home_id: string; plan: 'essential' | 'plus' | 'family_office' };

const PLAN_ENV = { essential: 'RAZORPAY_PLAN_ESSENTIAL', plus: 'RAZORPAY_PLAN_PLUS', family_office: 'RAZORPAY_PLAN_FAMILY_OFFICE' } as const;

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
    const planId = env(PLAN_ENV[body.plan]);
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
