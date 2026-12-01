import { useCallback, useEffect, useState } from 'react';
import { isLive, supabase } from '@/lib/supabase';
import { demoAdmin, demoBanner, onDemoSettingsChange } from './adminDemo';
import { liveAdmin } from './adminLive';
import type { AdminApi } from './adminTypes';

export const adminApi: AdminApi = isLive ? liveAdmin : demoAdmin;

/** Loads data for an admin screen; `reload()` after an action. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps);
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setData(await run());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, [run]);
  useEffect(() => { reload(); }, [reload]);
  return { data, error, loading, reload };
}

/** Runs an admin action, tracks busy state and turns error codes into readable text. */
export function useAction() {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const run = useCallback(async (key: string, fn: () => Promise<unknown>, done?: string) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      await fn();
      if (done) setNotice(done);
      return true;
    } catch (e) {
      setError(explain(e instanceof Error ? e.message : String(e)));
      return false;
    } finally {
      setBusy(null);
    }
  }, []);
  return { busy, error, notice, run, setError };
}

const MESSAGES: Record<string, string> = {
  admin_only: 'Only admins can do this.',
  cannot_suspend_self: "You can't suspend your own account.",
  cannot_demote_self: "You can't remove your own admin role.",
  not_a_manager: 'Pick someone with the manager role.',
  invalid_state: "That isn't possible in the item's current state.",
  vendor_inactive: 'That vendor is inactive.',
  amount_out_of_range: 'Amount must be between ₹1 and ₹1,00,000.',
  reason_required: 'Add a short reason.',
  out_of_range: 'Value is outside the allowed range.',
  wrong_type: 'Wrong kind of value for this setting.',
  invalid_phone: 'Enter a valid 10-digit mobile number.',
  name_required: 'Name is required.',
  name_and_city_required: 'Name and city are required.',
};
const explain = (msg: string) => {
  const code = Object.keys(MESSAGES).find((k) => msg.includes(k));
  return code ? MESSAGES[code] : msg;
};

/** Platform-wide banner set by admins (Settings › banner), shown in every app. */
export function useBanner() {
  const [text, setText] = useState(isLive ? '' : demoBanner());
  useEffect(() => {
    if (!isLive) return onDemoSettingsChange(() => setText(demoBanner()));
    supabase!.from('app_settings').select('value').eq('key', 'banner').maybeSingle()
      .then(({ data }) => setText(typeof data?.value === 'string' ? data.value : ''));
  }, []);
  return text;
}
