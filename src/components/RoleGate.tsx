import React from 'react';
import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { useStore } from '@/data/store';
import { homeRouteFor } from '@/lib/routes';
import type { Role } from '@/data/types';
import { color } from '@/theme/tokens';

/** Live mode: only signed-in users with one of `roles` get in. Demo mode is open. */
export function RoleGate({ roles, children }: { roles: Role[]; children: React.ReactNode }) {
  const { mode, ready, signedIn, role } = useStore();
  if (mode === 'demo') return <>{children}</>;
  if (!ready) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={color.teal700} /></View>;
  if (!signedIn) return <Redirect href="/sign-in" />;
  if (role && !roles.includes(role)) return <Redirect href={homeRouteFor(role)} />;
  return <>{children}</>;
}
