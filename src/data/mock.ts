import type {
  Appliance,
  ChatMessage,
  Home,
  Plan,
  ServiceRequest,
  Staff,
  Upcoming,
  Vendor,
} from './types';

/** Seed data for the pilot demo. Replaced by the Supabase adapter in production. */

export const CURRENT_HOME_ID = 'h-a1204';
export const CURRENT_VENDOR_ID = 'v-coolcare';

export const plans: Plan[] = [
  { id: 'essential', name: 'Essential', description: 'Your home, remembered and on autopilot', pricePerMonth: 2999, autoApproveUpto: 1500,
    benefits: ['AI home manager on chat, 24×7', '3D home profile with every appliance', 'Automatic service & renewal reminders', 'Vetted vendors with proof of work', 'Up to 8 requests a month'] },
  { id: 'plus', name: 'Plus', description: 'Everything handled, nothing to chase', pricePerMonth: 5999, highlight: true, autoApproveUpto: 3000,
    benefits: ['Everything in Essential', 'Unlimited requests', 'Preventive maintenance booked for you', 'Home staff & backup help', 'Priority 2-hour response'] },
  { id: 'family_office', name: 'Family Office', description: 'For homes that must never skip a beat', pricePerMonth: 9999, autoApproveUpto: 5000,
    benefits: ['Everything in Plus', 'Monthly home health visit', 'Parents care & NRI property support', 'Dedicated manager escalation line', 'Annual home report'] },
];

export const homes: Home[] = [
  { id: 'h-a1204', unit: 'A-1204', society: 'DLF Park Place', owners: 'Ananya & Rahul S.', plan: 'plus', memberSince: 'Oct 2026', notes: 'Dog at home: ask vendors to ring, not knock. No visits 1–3 pm (baby naps). Rahul approves anything over ₹2,000.' },
  { id: 'h-b0703', unit: 'B-0703', society: 'DLF Park Place', owners: 'Mehta family', plan: 'essential', memberSince: 'Nov 2026', notes: 'Elderly parents at home during the day.' },
  { id: 'h-c0402', unit: 'C-0402', society: 'DLF Park Place', owners: 'Iyer family', plan: 'plus', memberSince: 'Oct 2026', notes: 'Vegetarian kitchen.' },
  { id: 'h-a0908', unit: 'A-0908', society: 'DLF Park Place', owners: 'Kapoor family', plan: 'essential', memberSince: 'Nov 2026', notes: '' },
];

export const appliances: Appliance[] = [
  { id: 'ap1', homeId: 'h-a1204', name: 'Voltas 1.5T split AC', room: 'Master bedroom', ageYears: 4, warranty: 'Expired', lastService: '1 Dec 2026', nextDue: 'Mar 2027' },
  { id: 'ap2', homeId: 'h-a1204', name: 'Aquaguard RO', room: 'Kitchen', ageYears: 2, warranty: 'AMC till Aug', lastService: '3 Aug 2026', nextDue: 'Overdue', overdue: true },
  { id: 'ap3', homeId: 'h-a1204', name: 'Racold geyser 25L', room: 'Bath 1', ageYears: 6, warranty: 'Expired', lastService: null, nextDue: 'Replace soon', overdue: true },
];

export const staff: Staff[] = [
  { id: 's1', homeId: 'h-a1204', name: 'Sunita', role: 'Cook', hours: '7–10 am', salary: 9000, note: 'On leave 12–14 Dec · backup needed' },
  { id: 's2', homeId: 'h-a1204', name: 'Ramesh', role: 'Driver', hours: '9 am–7 pm', salary: 18000 },
];

export const upcoming: Upcoming[] = [
  { id: 'u1', homeId: 'h-a1204', title: 'RO filter change', detail: 'Overdue by 3 days', action: 'Book', urgent: true },
  { id: 'u2', homeId: 'h-a1204', title: 'Society maintenance · ₹6,850', detail: 'Due 5 Dec', action: 'Pay' },
  { id: 'u3', homeId: 'h-a1204', title: 'Car insurance renewal', detail: 'Due 18 Dec · 2 quotes ready', action: 'View' },
  { id: 'u4', homeId: 'h-a1204', title: 'Bedroom AC service', detail: 'Scheduled for March', action: 'Edit' },
];

export const vendors: Vendor[] = [
  { id: 'v-coolcare', name: 'CoolCare Services', person: 'Ravi', trade: 'AC & appliances', rating: 4.8, jobsInSociety: 23 },
  { id: 'v-sharma', name: 'Sharma Plumbing', person: 'Deepak', trade: 'Plumbing', rating: 4.9, jobsInSociety: 17 },
  { id: 'v-cleanpro', name: 'CleanPro', person: 'Meena', trade: 'Cleaning', rating: 4.7, jobsInSociety: 31 },
];

export const requests: ServiceRequest[] = [
  {
    id: 'T-1042', homeId: 'h-a1204', title: 'Bedroom AC rattling', detail: 'CoolCare · ₹699 paid', status: 'completed',
    createdAt: '1 Dec', aiTriage: 'AC · fan mount likely', slaLabel: 'Done', vendorId: 'v-coolcare', slot: 'Today 4–6 pm', estimate: 699,
    bill: [{ label: 'AC service', amount: 549 }, { label: 'Noise inspection', amount: 150 }],
    timeline: [
      { label: 'Request received on WhatsApp', at: '9:12 am' },
      { label: 'Matched to home profile, fix proposed', at: '9:14 am' },
      { label: 'Approved by you', at: '9:20 am' },
      { label: 'Ravi arrived', at: '4:32 pm' },
      { label: 'Completed, photos + bill added', at: '6:05 pm' },
    ],
    jobStep: 'submitted',
  },
  {
    id: 'T-1047', homeId: 'h-a1204', title: 'RO filter change', detail: 'Aquaguard visit · est. ₹450', status: 'awaiting_approval',
    createdAt: '1 Dec', aiTriage: 'Auto-reminder · Aquaguard', slaLabel: '4h', estimate: 450, slot: 'Tomorrow 10–12',
    timeline: [{ label: 'Created from maintenance calendar', at: '8:00 am' }],
  },
  {
    id: 'T-1039', homeId: 'h-a1204', title: 'Balcony door lock jammed', detail: 'Carpenter · Wed 10–12', status: 'vendor_booked',
    createdAt: '29 Nov', aiTriage: 'Carpentry · lock replacement', slaLabel: '1 day',
    timeline: [{ label: 'Request received', at: '29 Nov' }, { label: 'Vendor booked', at: '29 Nov' }],
  },
  {
    id: 'T-1050', homeId: 'h-b0703', title: 'Kitchen sink leaking', detail: 'Voice note + 1 photo', status: 'new',
    createdAt: '1 Dec', aiTriage: 'Plumbing · trap joint likely', slaLabel: '1h 10m', slaAtRisk: true, vendorId: 'v-sharma', estimate: 350, slot: 'Today 11 am–1 pm',
    timeline: [{ label: 'Voice note received', at: '8:47 am' }],
  },
  {
    id: 'T-1051', homeId: 'h-c0402', title: 'Cook on leave Thu–Sat', detail: 'Backup cook needed', status: 'new',
    createdAt: '1 Dec', aiTriage: 'Staff · backup cook needed', slaLabel: '1h 40m', slaAtRisk: true,
    timeline: [{ label: 'Message received', at: '8:20 am' }],
  },
  {
    id: 'T-1048', homeId: 'h-a0908', title: 'Geyser not heating', detail: 'CoolCare · Today 2–4 pm', status: 'vendor_booked',
    createdAt: '1 Dec', aiTriage: 'Electrical · thermostat', slaLabel: '6h', vendorId: 'v-coolcare', estimate: 450, slot: 'Today 2–4 pm',
    timeline: [{ label: 'Request received', at: '7:55 am' }],
    jobStep: 'offered',
  },
];

export const chat: ChatMessage[] = [
  { id: 'm1', from: 'family', text: 'Bedroom AC is rattling again, can someone check it today?', at: '9:12 am' },
  { id: 'm2', from: 'manager', text: 'On it, Ananya. Voltas 1.5T in the master bedroom: 4 yrs old, last serviced 8 Mar.', at: '9:14 am', proposalFor: 'T-1042' },
  { id: 'm3', from: 'family', text: 'Approved', at: '9:20 am' },
  { id: 'm4', from: 'manager', text: 'Booked. Ravi from CoolCare arrives around 4:30 pm.', at: '9:21 am' },
  { id: 'm5', from: 'manager', text: 'Filters cleaned, fan mount fixed. ₹699 paid. Next service: March.', at: '6:05 pm', doneFor: 'T-1042' },
];

export const walletBalance = 3240;
