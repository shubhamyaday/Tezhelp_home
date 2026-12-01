import React, { createContext, useContext } from 'react';
import { isLive } from '@/lib/supabase';
import { DemoStoreProvider } from './demo';
import { LiveStoreProvider } from './live';
import type { Store } from './storeTypes';

/**
 * One interface, two implementations:
 *  - Live: Supabase (set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY)
 *  - Demo: in-memory seed data, for pilots and design reviews
 */
const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  return isLive ? <LiveStoreProvider Ctx={Ctx}>{children}</LiveStoreProvider> : <DemoStoreProvider Ctx={Ctx}>{children}</DemoStoreProvider>;
}

export function useStore(): Store {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore must be used inside <StoreProvider>');
  return v;
}

export type { Store };
