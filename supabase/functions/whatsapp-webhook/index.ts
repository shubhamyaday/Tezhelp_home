// GET  /functions/v1/whatsapp-webhook   Meta verification handshake
// POST /functions/v1/whatsapp-webhook   Incoming WhatsApp messages (signed by Meta)
// Maps the sender's phone to their active home, stores the message, and turns it
// into a request + AI triage unless the home already has an open request from today.
import { admin, env, getSetting, hmacHex, HttpError, json, safeEqual, serve } from '../_shared/core.ts';
import { sendWhatsAppText } from '../_shared/integrations.ts';

serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === 'GET') {
    if (url.searchParams.get('hub.mode') === 'subscribe' && url.searchParams.get('hub.verify_token') === env('WHATSAPP_VERIFY_TOKEN')) {
      return new Response(url.searchParams.get('hub.challenge') ?? '', { status: 200 });
    }
    throw new HttpError(403, 'verify_failed');
  }

  const raw = await req.text();
  const sig = (req.headers.get('x-hub-signature-256') ?? '').replace('sha256=', '');
  if (!safeEqual(sig, await hmacHex(env('WHATSAPP_APP_SECRET'), raw))) throw new HttpError(401, 'bad_signature');

  const db = admin();
  const autoRequest = await getSetting('whatsapp_auto_request', true);
  const autoTriage = await getSetting('ai_auto_triage', true);
  const payload = JSON.parse(raw);
  const msgs = (payload.entry ?? []).flatMap((e: any) => (e.changes ?? []).flatMap((c: any) => c.value?.messages ?? []));

  for (const m of msgs) {
    const phone = String(m.from);
    const body: string = m.text?.body ?? m.image?.caption ?? (m.type === 'audio' ? '[Voice note]' : `[${m.type}]`);

    const { data: profile } = await db.from('profiles').select('id').eq('phone', phone).maybeSingle();
    const { data: res } = profile
      ? await db.from('residencies').select('id, home_id').eq('profile_id', profile.id).is('ended_on', null).not('verified_at', 'is', null).limit(1).maybeSingle()
      : { data: null };

    if (!res) {
      await sendWhatsAppText(phone, `Hi! This is TezHelp. To get started, set up your home here: ${env('APP_URL', 'https://tezhelp.in')}/family/sign-in`);
      continue;
    }

    // idempotent on Meta's message id (webhooks are retried)
    const { error: dup } = await db.from('messages').insert({
      home_id: res.home_id, residency_id: res.id, sender: profile!.id, from_role: 'family', body, wa_message_id: m.id,
    });
    if (dup) continue;

    const since = new Date(Date.now() - 12 * 3600_000).toISOString();
    const { count } = await db.from('requests').select('id', { count: 'exact', head: true })
      .eq('home_id', res.home_id).in('status', ['new', 'awaiting_approval']).gte('created_at', since);
    if (!count && autoRequest) {
      const { data: created } = await db.from('requests').insert({
        home_id: res.home_id, residency_id: res.id, title: body.slice(0, 120), detail: body, source: 'whatsapp',
      }).select('id').single();
      if (created) await db.from('request_events').insert({ request_id: created.id, label: 'Request received on WhatsApp' });
      if (created && autoTriage) {
        // fire-and-forget triage
        fetch(`${env('SUPABASE_URL')}/functions/v1/ai-triage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-webhook-secret': env('INTERNAL_WEBHOOK_SECRET'), Authorization: `Bearer ${env('SUPABASE_ANON_KEY')}` },
          body: JSON.stringify({ request_id: created.id }),
        }).catch((e) => console.error('triage_dispatch_failed', e));
      }
    }
  }
  return json({ ok: true });
});
