import type { PlanId, RequestStatus, Role } from './types';

export interface Overview {
  homes: number;
  societies: number;
  families: number;
  managers: number;
  vendors_active: number;
  suspended_users: number;
  pending_claims: number;
  subscriptions_active: number;
  mrr: number;
  open_requests: number;
  sla_breached: number;
  completed_30d: number;
  gmv_30d: number;
  avg_rating_30d: number | null;
  avg_completeness: number;
  payouts_pending: number;
  payouts_pending_amount: number;
  by_status: Partial<Record<RequestStatus, number>>;
  alerts: { kind: 'sla' | 'payout' | 'vendor' | 'claim' | 'wallet'; text: string; ref: string }[];
}

export interface AdminUser {
  id: string;
  name: string;
  phone: string;
  role: Role;
  suspended: boolean;
  createdAt: string;
  homes: string[];
}

export interface AdminSociety {
  id: string;
  name: string;
  locality: string;
  city: string;
  pinCode: string;
  managerId: string | null;
  managerName: string;
  homes: number;
}

export interface AdminHome {
  id: string;
  unit: string;
  societyId: string | null;
  society: string;
  plan: PlanId | null;
  completeness: number;
  managerId: string | null;
  managerName: string;
  residents: string;
  openRequests: number;
  wallet: number;
}

export interface Claim {
  residencyId: string;
  homeUnit: string;
  society: string;
  person: string;
  phone: string;
  kind: string;
  createdAt: string;
}

export interface AdminRequest {
  id: string;
  homeId: string;
  unit: string;
  title: string;
  status: RequestStatus | 'cancelled';
  vendorId: string | null;
  vendorName: string;
  estimate: number | null;
  slaDueAt: string;
  createdAt: string;
  source: string;
}

export interface AdminVendor {
  id: string;
  name: string;
  person: string;
  phone: string;
  trades: string[];
  rating: number;
  active: boolean;
  kyc: boolean;
  linked: boolean;
  jobsDone: number;
}

export interface Payout {
  id: string;
  vendorName: string;
  requestId: string;
  amount: number;
  status: 'pending' | 'processing' | 'paid' | 'failed';
  createdAt: string;
}

export interface Subscription {
  id: string;
  unit: string;
  plan: PlanId;
  status: string;
  periodEnd: string | null;
}

export interface LedgerEntry {
  id: string;
  unit: string;
  amount: number;
  reason: string;
  at: string;
}

export interface Setting {
  key: string;
  value: unknown;
  description: string;
  updatedAt: string;
}

export interface ServiceInterval {
  category: string;
  months: number;
  label: string;
}

export interface AuditEntry {
  id: string;
  actor: string;
  action: string;
  target: string;
  details: string;
  at: string;
}

/** Everything the admin console can read or do. Live = Supabase admin RPCs; demo = in memory. */
export interface AdminPlan {
  id: 'essential' | 'plus' | 'family_office';
  name: string;
  tagline: string;
  price: number;
  benefits: string[];
  autoApproveUpto: number;
  highlight: boolean;
  active: boolean;
  members: number;
}
export interface ServiceSociety { id: string; name: string; locality: string; inService: boolean; homes: number; waitlist: number }

export interface AdminApi {
  plans(): Promise<AdminPlan[]>;
  savePlan(p: Omit<AdminPlan, 'members'>): Promise<void>;
  serviceAreas(q?: string): Promise<ServiceSociety[]>;
  setServiceArea(societyId: string, on: boolean): Promise<void>;

  overview(): Promise<Overview>;

  users(q?: string, role?: Role | 'all'): Promise<AdminUser[]>;
  setRole(userId: string, role: Role): Promise<void>;
  setSuspended(userId: string, suspended: boolean, reason?: string): Promise<void>;
  renameUser(userId: string, name: string): Promise<void>;
  invite(phone: string, name: string, role: Role, pin: string): Promise<void>;
  resetPin(userId: string, pin: string): Promise<void>;

  societies(): Promise<AdminSociety[]>;
  saveSociety(s: { id?: string; name: string; locality: string; city: string; pinCode: string; managerId: string | null }): Promise<void>;
  homes(q?: string): Promise<AdminHome[]>;
  assignManager(homeId: string, managerId: string): Promise<void>;
  claims(): Promise<Claim[]>;
  verifyClaim(residencyId: string): Promise<void>;
  rejectClaim(residencyId: string, reason: string): Promise<void>;

  requests(status?: string): Promise<AdminRequest[]>;
  reassignVendor(requestId: string, vendorId: string): Promise<void>;
  cancelRequest(requestId: string, reason: string): Promise<void>;

  vendors(): Promise<AdminVendor[]>;
  saveVendor(v: { id?: string; name: string; person: string; phone: string; trades: string[] }): Promise<void>;
  setVendorStatus(vendorId: string, patch: { active?: boolean; kyc?: boolean }): Promise<void>;

  payouts(): Promise<Payout[]>;
  subscriptions(): Promise<Subscription[]>;
  ledger(): Promise<LedgerEntry[]>;
  walletAdjust(homeId: string, amount: number, reason: string): Promise<void>;
  setPayoutStatus(payoutId: string, status: 'pending' | 'paid'): Promise<void>;

  settings(): Promise<Setting[]>;
  setSetting(key: string, value: unknown): Promise<void>;
  intervals(): Promise<ServiceInterval[]>;
  setInterval(category: string, months: number, label: string): Promise<void>;

  audit(): Promise<AuditEntry[]>;
}
