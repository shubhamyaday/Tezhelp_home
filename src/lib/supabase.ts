import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

/** True when the app is pointed at a real backend; otherwise the demo store runs. */
export const isLive = !!(url && anonKey);

export const supabase: SupabaseClient | null = isLive
  ? createClient(url!, anonKey!, {
      auth: {
        storage: Platform.OS === 'web' ? undefined : AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    })
  : null;

/** Indian mobile numbers in E.164 for Supabase phone auth. */
export const toE164 = (phone: string) => {
  const d = phone.replace(/\D/g, '');
  return d.length === 10 ? `+91${d}` : `+${d}`;
};

const FRIENDLY: Record<string, string> = {
  wrong_pin: 'Wrong PIN, try again',
  locked: 'Too many wrong tries. Try again in 15 minutes, or ask your admin to reset your PIN.',
  no_account: 'No account for this number yet',
  no_pin: 'This number has no PIN yet',
  already_registered: 'This number already has an account. Sign in with your PIN.',
  account_suspended: 'This account is suspended. Contact TezHelp support.',
  invalid_phone: 'Enter a valid 10-digit Indian mobile number',
  pin_must_be_6_digits: 'The PIN must be exactly 6 digits',
  pin_too_simple: 'That PIN is too easy to guess. Avoid 123456 or repeated digits.',
  admin_only: 'Only admins can do this',
};
const SETUP: Record<string, string> = {
  ANTHROPIC_API_KEY: 'AI is not switched on yet: add the ANTHROPIC_API_KEY secret in Supabase.',
  RAZORPAY_KEY_ID: 'Payments are not switched on yet: add the Razorpay keys in Supabase.',
  RAZORPAY_KEY_SECRET: 'Payments are not switched on yet: add the Razorpay keys in Supabase.',
  WHATSAPP_TOKEN: 'WhatsApp is not connected yet.',
  WHATSAPP_PHONE_NUMBER_ID: 'WhatsApp is not connected yet.',
};
export const friendly = (code: string) => {
  if (code.startsWith('missing_env_')) {
    const k = code.slice('missing_env_'.length);
    return SETUP[k] ?? `This feature needs the ${k} secret in Supabase.`;
  }
  if (code === 'Edge Function returned a non-2xx status code') return 'Something went wrong on the server. Please try again.';
  return FRIENDLY[code] ?? code;
};

/** Calls an Edge Function and turns error bodies into readable messages. */
export async function callFn<T = any>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase!.functions.invoke(name, { body });
  if (error) {
    let code = error.message;
    try {
      const j = await (error as any).context?.json?.();
      code = j?.error ?? code;
      if (j?.error === 'wrong_pin' && typeof j.attempts_left === 'number') {
        throw new Error(`Wrong PIN. ${j.attempts_left} ${j.attempts_left === 1 ? 'try' : 'tries'} left.`);
      }
    } catch (e) {
      if (e instanceof Error && e.message.startsWith('Wrong PIN')) throw e;
    }
    throw new Error(friendly(code));
  }
  return data as T;
}
