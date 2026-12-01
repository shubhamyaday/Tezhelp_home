import type { Role } from '@/data/types';

/** Where each role lands after signing in. */
export const homeRouteFor = (role: Role | null) =>
  role === 'admin' ? '/admin' : role === 'manager' ? '/manager' : role === 'vendor' ? '/vendor' : '/family/home';
