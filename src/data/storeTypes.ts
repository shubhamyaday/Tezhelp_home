import type {
  Appliance, ChatMessage, Home, HouseholdItem, LabelFields, NewAsset, NewHomeInput, Plan, PlanId,
  ProposalInput, Role, ServiceRequest, Contact, OutgoingMedia, Society, Staff, Upcoming, Vendor,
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

  /** PIN sign-in (current). OTP functions below are kept for when SMS is switched on. */
  pinStatus: (phone: string) => Promise<{ has_account: boolean; has_pin: boolean }>;
  pinSignIn: (phone: string, pin: string) => Promise<Role>;
  pinSignUp: (phone: string, pin: string, fullName: string) => Promise<Role>;
  sendOtp: (phone: string) => Promise<void>;
  verifyOtp: (phone: string, code: string) => Promise<Role>;
  /** Demo only: enter an app as a role without signing in. */
  demoEnter: (role: Role) => void;
  signOut: () => Promise<void>;

  searchSocieties: (q: string) => Promise<Society[]>;
  joinWaitlist: (societyId: string) => Promise<void>;
  createHome: (input: NewHomeInput) => Promise<string>;

  setPlan: (plan: PlanId) => Promise<void>;
  addMoney: (amount: number) => Promise<void>;
  approve: (id: string) => Promise<void>;
  rate: (id: string, rating: number) => Promise<void>;
  sendMessage: (text: string) => Promise<void>;
  /** Family: send a photo or voice note to the home's chat. */
  sendMedia: (m: OutgoingMedia) => Promise<void>;
  /** The family's home manager (or support) for the call button. */
  contact: Contact | null;
  /** Manager: read and reply to one home's chat. `chatTick` changes when any message arrives. */
  homeChat: (homeId: string) => Promise<ChatMessage[]>;
  sendToHome: (homeId: string, text: string, media?: OutgoingMedia) => Promise<void>;
  chatTick: number;

  triage: (id: string) => Promise<void>;
  proposeFix: (p: ProposalInput) => Promise<void>;
  /** Welcome home visit (created automatically when membership starts). */
  scheduleVisit: (requestId: string, slotStart: string) => Promise<void>;
  completeVisit: (requestId: string) => Promise<void>;
  readLabel: (homeId: string, photoUri: string) => Promise<{ fields: LabelFields; photoPath: string | null }>;
  saveAsset: (a: NewAsset) => Promise<void>;

  advanceJob: (id: string) => Promise<void>;
  declineJob: (id: string) => Promise<void>;
  submitJob: (id: string, total: number, beforeUri: string, afterUri: string) => Promise<void>;

  requestById: (id: string) => ServiceRequest | undefined;
  refresh: () => Promise<void>;
}

export type { HouseholdItem };
