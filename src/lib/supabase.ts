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
