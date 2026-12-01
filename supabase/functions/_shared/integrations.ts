// Third-party APIs: Anthropic (AI), WhatsApp Cloud API, Razorpay, Expo push.
import { env, HttpError } from './core.ts';

// ---------- Anthropic ----------
type Block =
  | { type: 'text'; text: string }
  | { type: 'image'; source: { type: 'base64'; media_type: string; data: string } };

/** Calls Claude and parses a single JSON object from the reply. */
export async function claudeJson<T>(system: string, content: Block[], maxTokens = 1024): Promise<T> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': env('ANTHROPIC_API_KEY'),
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: env('ANTHROPIC_MODEL', 'claude-sonnet-5-5'),
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content }],
    }),
  });
  if (!res.ok) throw new HttpError(502, `ai_error_${res.status}`);
  const data = await res.json();
  const text: string = (data.content ?? []).filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('');
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new HttpError(502, 'ai_no_json');
  return JSON.parse(match[0]) as T;
}

// ---------- WhatsApp Cloud API ----------
export async function sendWhatsAppText(toPhone: string, body: string): Promise<string | null> {
  const version = env('WHATSAPP_API_VERSION', 'v21.0');
  const res = await fetch(`https://graph.facebook.com/${version}/${env('WHATSAPP_PHONE_NUMBER_ID')}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('WHATSAPP_TOKEN')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: toPhone.replace(/\D/g, ''), type: 'text', text: { body } }),
  });
  if (!res.ok) {
    console.error('whatsapp_send_failed', res.status, await res.text());
    return null;
  }
  const data = await res.json();
  return data.messages?.[0]?.id ?? null;
}

// ---------- Razorpay ----------
const rzpAuth = () => 'Basic ' + btoa(`${env('RAZORPAY_KEY_ID')}:${env('RAZORPAY_KEY_SECRET')}`);

export async function razorpay<T>(path: string, body: unknown, base = 'https://api.razorpay.com/v1'): Promise<T> {
  const res = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: { Authorization: rzpAuth(), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new HttpError(502, `razorpay_${data?.error?.code ?? res.status}`);
  return data as T;
}

// ---------- Expo push ----------
export async function pushToTokens(tokens: string[], title: string, body: string, data: Record<string, unknown> = {}) {
  const valid = tokens.filter((t) => t?.startsWith('ExponentPushToken'));
  if (!valid.length) return 0;
  const res = await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(valid.map((to) => ({ to, title, body, data, sound: 'default' }))),
  });
  if (!res.ok) console.error('push_failed', res.status);
  return valid.length;
}
