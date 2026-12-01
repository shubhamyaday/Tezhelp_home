import React, { useCallback, useMemo, useReducer } from 'react';
import * as seed from './mock';
import type { Store } from './storeTypes';
import type { Appliance, ChatMessage, Home, JobStep, PlanId, Role, ServiceRequest, Society } from './types';

/** In-memory store used when no backend is configured (pilot demos, design reviews). */

interface State {
  signedIn: boolean;
  role: Role | null;
  homeId: string | null;
  plan: PlanId | null;
  wallet: number;
  homes: Home[];
  appliances: Appliance[];
  requests: ServiceRequest[];
  chat: ChatMessage[];
  completeness: Record<string, number>;
}

type Action =
  | { type: 'enter'; role: Role; homeId: string | null }
  | { type: 'signOut' }
  | { type: 'patch'; patch: Partial<State> }
  | { type: 'updateRequest'; id: string; fn: (r: ServiceRequest) => ServiceRequest }
  | { type: 'addRequest'; r: ServiceRequest }
  | { type: 'chat'; msgs: ChatMessage[] };

const JOB_FLOW: JobStep[] = ['offered', 'accepted', 'on_the_way', 'working', 'submitted'];
const now = () => new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }).toLowerCase();
const mid = () => `m${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
let seq = 1060;
const wait = (ms = 300) => new Promise((r) => setTimeout(r, ms));

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'enter':
      return { ...s, signedIn: true, role: a.role, homeId: a.homeId };
    case 'signOut':
      return { ...s, signedIn: false, role: null };
    case 'patch':
      return { ...s, ...a.patch };
    case 'updateRequest':
      return { ...s, requests: s.requests.map((r) => (r.id === a.id ? a.fn(r) : r)) };
    case 'addRequest':
      return { ...s, requests: [a.r, ...s.requests] };
    case 'chat':
      return { ...s, chat: [...s.chat, ...a.msgs] };
  }
}

const initial: State = {
  signedIn: false,
  role: null,
  homeId: seed.CURRENT_HOME_ID,
  plan: 'plus',
  wallet: seed.walletBalance,
  homes: seed.homes,
  appliances: seed.appliances,
  requests: seed.requests,
  chat: seed.chat,
  completeness: { 'h-a1204': 86, 'h-b0703': 41, 'h-c0402': 72, 'h-a0908': 35 },
};

const societies: Society[] = [
  { id: 'soc-lakeside', name: 'DLF Park Place', locality: 'Sector 54, Golf Course Road', city: 'Gurugram', homesOnTezHelp: 32, inService: true },
  { id: 'soc-palm', name: 'DLF The Crest', locality: 'Sector 54, Golf Course Road', city: 'Gurugram', homesOnTezHelp: 11, inService: true },
  { id: 'soc-brigade', name: 'Nirvana Country', locality: 'Sector 50', city: 'Gurugram', homesOnTezHelp: 0, inService: false },
];

export function DemoStoreProvider({ children, Ctx }: { children: React.ReactNode; Ctx: React.Context<Store | null> }) {
  const [s, dispatch] = useReducer(reducer, initial);
  const requestById = useCallback((id: string) => s.requests.find((r) => r.id === id), [s.requests]);
  const upd = (id: string, fn: (r: ServiceRequest) => ServiceRequest) => dispatch({ type: 'updateRequest', id, fn });
  const ev = (label: string) => ({ label, at: now() });

  const value = useMemo<Store>(() => ({
    mode: 'demo',
    ready: true,
    role: s.role,
    signedIn: s.signedIn,
    homeId: s.homeId,
    vendorId: seed.CURRENT_VENDOR_ID,
    homes: s.homes,
    appliances: s.appliances,
    staff: seed.staff,
    upcoming: seed.upcoming.filter((u) => u.homeId === s.homeId),
    vendors: seed.vendors,
    plans: seed.plans,
    plan: s.plan,
    wallet: s.wallet,
    requests: s.requests,
    chat: s.chat,
    completeness: s.completeness,

    // Demo: any number; PIN 000000 is "wrong". Numbers ending 0000 are new (no account yet).
    pinStatus: async (phone) => { await wait(200); const isNew = phone.replace(/\D/g, '').endsWith('0000'); return { has_account: !isNew, has_pin: !isNew }; },
    pinSignIn: async (phone, pin) => {
      await wait(400);
      if (pin === '000000') throw new Error('Wrong PIN. 4 tries left.');
      dispatch({ type: 'enter', role: 'family', homeId: seed.CURRENT_HOME_ID });
      return 'family';
    },
    pinSignUp: async () => {
      await wait(400);
      dispatch({ type: 'enter', role: 'family', homeId: null });
      return 'family';
    },
    sendOtp: async () => { await wait(); },
    // Demo: numbers ending 0000 behave like a brand-new family with no home yet.
    verifyOtp: async (phone) => {
      await wait(400);
      dispatch({ type: 'enter', role: 'family', homeId: phone.endsWith('0000') ? null : seed.CURRENT_HOME_ID });
      return 'family';
    },
    demoEnter: (role) => dispatch({ type: 'enter', role, homeId: role === 'family' ? seed.CURRENT_HOME_ID : null }),
    signOut: async () => dispatch({ type: 'signOut' }),

    joinWaitlist: async () => { await wait(300); },
    searchSocieties: async (q) => { const t = q.toLowerCase().trim(); return societies.filter((x) => `${x.name} ${x.locality}`.toLowerCase().includes(t)); },
    createHome: async (input) => {
      await wait(500);
      const soc = societies.find((x) => x.id === input.societyId);
      const id = `h-new-${Date.now()}`;
      const home: Home = { id, unit: `${input.tower}-${input.unit}`, society: soc?.name ?? '', owners: 'You', plan: 'essential', memberSince: 'Dec 2026', notes: input.pets ? `Pets: ${input.pets}` : '' };
      const placeholders: Appliance[] = input.items.flatMap((it) =>
        Array.from({ length: it.count }, (_, i) => ({ id: `${id}-${it.category}-${i}`, homeId: id, name: it.category, room: '—', ageYears: 0, warranty: 'Unknown', lastService: null, nextDue: 'After audit' })),
      );
      const audit: ServiceRequest = {
        id: `T-${++seq}`, homeId: id, title: 'Home audit', detail: 'Free 60-minute home profile audit', status: 'vendor_booked',
        createdAt: 'Today', aiTriage: 'Audit', slaLabel: '—', slot: new Date(input.auditSlot).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }),
        timeline: [ev('Audit booked')],
      };
      dispatch({ type: 'patch', patch: { homes: [...s.homes, home], appliances: [...s.appliances, ...placeholders], homeId: id, completeness: { ...s.completeness, [id]: 25 + Math.min(10, placeholders.length * 2) } } });
      dispatch({ type: 'addRequest', r: audit });
      return id;
    },

    setPlan: async (plan) => {
      const first = !s.plan && s.homeId && !s.requests.some((r) => r.homeId === s.homeId && r.category === 'home_visit');
      dispatch({ type: 'patch', patch: { plan } });
      if (first) {
        dispatch({ type: 'addRequest', r: {
          id: `T-${Math.floor(Math.random() * 9000) + 1000}`, homeId: s.homeId!, title: 'Welcome home visit', category: 'home_visit',
          detail: 'Your home manager visits to walk through the home and set up your home profile.',
          status: 'new', createdAt: 'Today', aiTriage: 'Home visit', slaLabel: '24h left', timeline: [ev('Membership active · visit due within 24 hours')],
        } });
        dispatch({ type: 'chat', msgs: [{ id: mid(), from: 'manager', text: 'Welcome to TezHelp! Your home manager will visit within 24 hours to set up your home profile.', at: now() }] });
      }
    },
    addMoney: async (amount) => dispatch({ type: 'patch', patch: { wallet: s.wallet + amount } }),
    approve: async (id) => {
      const r = requestById(id);
      if (!r || r.status !== 'awaiting_approval') return;
      upd(id, (x) => ({ ...x, status: 'vendor_booked', jobStep: 'offered', detail: x.slot ? `Vendor booked · ${x.slot}` : 'Vendor booked', timeline: [...x.timeline, ev('Approved by you')] }));
      dispatch({ type: 'chat', msgs: [
        { id: mid(), from: 'family', text: 'Approved', at: now() },
        { id: mid(), from: 'manager', text: `Booked for ${r.slot ?? 'the next free slot'}. I'll share photos and the bill after.`, at: now() },
      ] });
    },
    rate: async (id, rating) => upd(id, (x) => ({ ...x, rating })),
    sendMessage: async (text) => {
      const id = `T-${++seq}`;
      dispatch({ type: 'addRequest', r: {
        id, homeId: s.homeId ?? seed.CURRENT_HOME_ID, title: text.length > 40 ? `${text.slice(0, 40)}…` : text, detail: 'Your manager is on it',
        status: 'new', createdAt: 'Today', aiTriage: 'Awaiting triage', slaLabel: '2h', timeline: [ev('Request received in app')],
      } });
      dispatch({ type: 'chat', msgs: [
        { id: mid(), from: 'family', text, at: now() },
        { id: mid(), from: 'manager', text: `Got it. I've logged this as ${id} and will send options shortly.`, at: now() },
      ] });
    },

    sendMedia: async (m) => {
      dispatch({ type: 'chat', msgs: [{ id: mid(), from: 'family', text: '', at: now(), media: { kind: m.kind, url: m.uri, seconds: m.seconds } }] });
      await wait(500);
      dispatch({ type: 'chat', msgs: [{ id: mid(), from: 'manager', text: m.kind === 'audio' ? 'Got your voice note, listening now.' : 'Thanks for the photo, checking it now.', at: now() }] });
    },
    contact: { name: 'Priya Sharma', phone: '919800000003' },
    chatTick: s.chat.length,
    homeChat: async (homeId) => (homeId === seed.CURRENT_HOME_ID ? s.chat : []),
    sendToHome: async (homeId, text, media) => {
      if (homeId !== seed.CURRENT_HOME_ID) return;
      dispatch({ type: 'chat', msgs: [{ id: mid(), from: 'manager', text, at: now(), media: media ? { kind: media.kind, url: media.uri, seconds: media.seconds } : undefined }] });
    },

    triage: async (id) => {
      await wait(600);
      upd(id, (x) => ({ ...x, aiTriage: x.aiTriage === 'Awaiting triage' ? 'General repair · check on visit' : x.aiTriage, timeline: [...x.timeline, ev('AI triage done')] }));
    },
    proposeFix: async (p) => {
      const r = requestById(p.requestId);
      upd(p.requestId, (x) => ({
        ...x, status: 'awaiting_approval', vendorId: p.vendorId, estimate: p.estimate,
        slot: new Date(p.slotStart).toLocaleString('en-IN', { weekday: 'short', hour: 'numeric' }), detail: `Fix proposed · est. ₹${p.estimate}`,
        timeline: [...x.timeline, ev('Fix proposed to family')],
      }));
      if (r?.homeId === s.homeId) dispatch({ type: 'chat', msgs: [{ id: mid(), from: 'manager', text: p.message, at: now(), proposalFor: p.requestId }] });
    },
    scheduleVisit: async (id, slotStart) => {
      const when = new Date(slotStart).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
      upd(id, (x) => ({ ...x, status: 'vendor_booked', slot: when, detail: 'Home visit scheduled', timeline: [...x.timeline, ev(`Visit scheduled for ${when}`)] }));
    },
    completeVisit: async (id) => {
      upd(id, (x) => ({ ...x, status: 'completed', slaLabel: 'Done', detail: 'Home visit done', timeline: [...x.timeline, ev('Visit completed')] }));
    },
    readLabel: async () => {
      await wait(900);
      return {
        photoPath: null,
        fields: { category: 'ac', brand: 'Voltas', model: '183V CZT', serial: '4S21 0098 7731', capacity: '1.5 ton', manufactured_on: '2022-03-01', confidence: 'high' },
      };
    },
    saveAsset: async (a) => {
      const age = a.manufactured_on ? Math.max(0, new Date().getFullYear() - Number(a.manufactured_on.slice(0, 4))) : 0;
      const item: Appliance = {
        id: `ap-${Date.now()}`, homeId: a.homeId, name: [a.brand, a.model, a.capacity].filter(Boolean).join(' ') || (a.category ?? 'Appliance'),
        room: a.roomName ?? '—', ageYears: age, warranty: 'Check', lastService: a.lastServiceOn ?? null, nextDue: 'Planned',
      };
      dispatch({ type: 'patch', patch: { appliances: [...s.appliances, item], completeness: { ...s.completeness, [a.homeId]: Math.min(100, (s.completeness[a.homeId] ?? 0) + 5) } } });
    },

    advanceJob: async (id) =>
      upd(id, (x) => {
        const i = JOB_FLOW.indexOf(x.jobStep ?? 'offered');
        const step = JOB_FLOW[Math.min(i + 1, JOB_FLOW.length - 2)];
        return { ...x, jobStep: step, status: step === 'accepted' ? 'vendor_booked' : 'in_progress', timeline: [...x.timeline, ev(`Vendor: ${step.replace(/_/g, ' ')}`)] };
      }),
    declineJob: async (id) => upd(id, (x) => ({ ...x, vendorId: undefined, jobStep: undefined, status: 'new' })),
    submitJob: async (id, total) => {
      await wait(400);
      upd(id, (x) => ({ ...x, jobStep: 'submitted', status: 'completed', bill: [{ label: 'Service', amount: total }], timeline: [...x.timeline, ev('Completed, photos + bill added')] }));
    },

    requestById,
    refresh: async () => {},
  }), [s, requestById]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
