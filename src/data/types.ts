export type RequestStatus =
  | 'new'
  | 'awaiting_approval'
  | 'vendor_booked'
  | 'in_progress'
  | 'completed';

export type JobStep = 'offered' | 'accepted' | 'on_the_way' | 'working' | 'submitted';

export interface Home {
  id: string;
  unit: string;
  society: string;
  owners: string;
  plan: PlanId;
  memberSince: string;
  notes: string;
}

export interface Appliance {
  id: string;
  homeId: string;
  name: string;
  room: string;
  ageYears: number;
  warranty: string;
  lastService: string | null;
  nextDue: string;
  overdue?: boolean;
}

export interface Staff {
  id: string;
  homeId: string;
  name: string;
  role: string;
  hours: string;
  salary: number;
  note?: string;
}

export interface Upcoming {
  id: string;
  homeId: string;
  title: string;
  detail: string;
  action: 'Book' | 'Pay' | 'View' | 'Edit';
  urgent?: boolean;
}

export interface Vendor {
  id: string;
  name: string;
  person: string;
  trade: string;
  rating: number;
  jobsInSociety: number;
}

export interface BillLine {
  label: string;
  amount: number;
}

export interface TimelineEvent {
  label: string;
  at: string;
}

export interface ServiceRequest {
  id: string;
  homeId: string;
  title: string;
  detail: string;
  status: RequestStatus;
  /** 'home_visit' for the welcome visit after membership; 'audit' for a booked audit. */
  category?: string;
  createdAt: string;
  aiTriage: string;
  slaLabel: string;
  slaAtRisk?: boolean;
  vendorId?: string;
  slot?: string;
  estimate?: number;
  bill?: BillLine[];
  timeline: TimelineEvent[];
  jobStep?: JobStep;
  rating?: number;
}

export interface ChatMessage {
  id: string;
  from: 'family' | 'manager';
  text: string;
  at: string;
  /** Optional structured card attached to a manager message. */
  proposalFor?: string;
  doneFor?: string;
  /** Photo or voice note. `url` is a short-lived signed link (or a local file while sending). */
  media?: { kind: 'image' | 'audio'; url?: string; seconds?: number };
  /** Shown before the server confirms; `failed` if it could not be sent. */
  pending?: boolean;
  failed?: boolean;
}

export interface Contact { name: string; phone: string | null }
export interface OutgoingMedia { kind: 'image' | 'audio'; uri: string; seconds?: number }

export type PlanId = 'essential' | 'plus' | 'family_office';

export interface Plan {
  id: PlanId;
  name: string;
  description: string;
  pricePerMonth: number;
  benefits?: string[];
  highlight?: boolean;
  /** AI may book jobs up to this amount without asking the family. */
  autoApproveUpto?: number;
}

export type Role = 'family' | 'manager' | 'vendor' | 'admin';

export interface HouseholdItem {
  category: string;
  count: number;
}

export type RoomKind = 'bedroom' | 'bathroom' | 'kitchen' | 'living' | 'dining' | 'balcony' | 'utility' | 'study' | 'pooja' | 'parking' | 'terrace' | 'other';

export interface Society {
  id: string;
  name: string;
  locality: string;
  city: string;
  homesOnTezHelp?: number;
  /** We serve this society now (launch area); others can join the waitlist. */
  inService?: boolean;
  serviceArea?: string | null;
}

export interface NewHomeInput {
  societyId: string;
  tower: string;
  unit: string;
  bhk: number;
  kind: 'owner' | 'tenant';
  adults: number;
  kids: number;
  pets: string;
  rooms: { kind: RoomKind; name: string }[];
  items: HouseholdItem[];
  auditSlot: string; // ISO datetime
}

/** Fields read from an appliance label photo; the manager confirms before saving. */
export interface LabelFields {
  category: string | null;
  brand: string | null;
  model: string | null;
  serial: string | null;
  capacity: string | null;
  manufactured_on: string | null;
  confidence?: 'high' | 'medium' | 'low';
}

export interface NewAsset extends LabelFields {
  homeId: string;
  roomName?: string;
  notes?: string;
  lastServiceOn?: string | null;
  labelPhotoPath?: string | null;
}

export interface ProposalInput {
  requestId: string;
  vendorId: string;
  estimate: number;
  slotStart: string; // ISO
  slotEnd: string;   // ISO
  message: string;
}
