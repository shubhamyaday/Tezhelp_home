import type {
  Appliance, ChatMessage, Home, HouseholdItem, LabelFields, NewAsset, NewHomeInput, Plan, PlanId,
  ProposalInput, Role, ServiceRequest, Society, Staff, Upcoming, Vendor,
} from './types';

/** Everything screens can read or do. Implemented by the demo store and the Supabase store. */
export interface Store {
  mode: 'demo' | 'live';
  ready: boolean;
  role: Role | null;
  signedIn: boolean;
  /** Family: the home they live in (null until set up). */
  homeId: string | null;
  /** Vendor: their vendor id. */
  vendorId: string | null;

  homes: Home[];
  appliances: Appliance[];
  staff: Staff[];
  upcoming: Upcoming[];
  vendors: Vendor[];
  plans: Plan[];
  plan: PlanId | null;
  wallet: number;
  requests: ServiceRequest[];
  chat: ChatMessage[];
  /** Home profile completeness (0-100) per home id. */
  completeness: Record<string, number>;

  sendOtp: (phone: string) => Promise<void>;
  verifyOtp: (phone: string, code: string) => Promise<Role>;
  /** Demo only: enter an app as a role without signing in. */
  demoEnter: (role: Role) => void;
  signOut: () => Promise<void>;

  searchSocieties: (q: string) => Promise<Society[]>;
  createHome: (input: NewHomeInput) => Promise<string>;

  setPlan: (plan: PlanId) => Promise<void>;
  addMoney: (amount: number) => Promise<void>;
  approve: (id: string) => Promise<void>;
  rate: (id: string, rating: number) => Promise<void>;
  sendMessage: (text: string) => Promise<void>;

  triage: (id: string) => Promise<void>;
  proposeFix: (p: ProposalInput) => Promise<void>;
  readLabel: (homeId: string, photoUri: string) => Promise<{ fields: LabelFields; photoPath: string | null }>;
  saveAsset: (a: NewAsset) => Promise<void>;

  advanceJob: (id: string) => Promise<void>;
  declineJob: (id: string) => Promise<void>;
  submitJob: (id: string, total: number, beforeUri: string, afterUri: string) => Promise<void>;

  requestById: (id: string) => ServiceRequest | undefined;
  refresh: () => Promise<void>;
}

export type { HouseholdItem };
