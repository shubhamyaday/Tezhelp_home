import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import type { Session } from '@supabase/supabase-js';
import { callFn, friendly, supabase, toE164 } from '@/lib/supabase';
import { registerPush } from '@/lib/push';
import { plans as PLANS } from './mock';
import type { Store } from './storeTypes';
import type {
  Appliance, ChatMessage, Contact, Home, OutgoingMedia, Plan, JobStep, PlanId, RequestStatus, Role, ServiceRequest, Staff, Upcoming, Vendor,
} from './types';

/** Supabase-backed store. Reads go through RLS; writes go through RPCs and Edge Functions. */

const sb = () => supabase!;
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }).toLowerCase();
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const fmtSlot = (a?: string | null, b?: string | null) =>
  a ? `${new Date(a).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })} ${fmtTime(a)}${b ? `–${fmtTime(b)}` : ''}` : undefined;
const slaLabel = (iso: string) => {
  const mins = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  if (mins <= 0) return 'Overdue';
  return mins < 60 ? `${mins}m` : mins < 48 * 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${Math.round(mins / 1440)} days`;
};
const yearsSince = (d?: string | null) => (d ? Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 3.156e10)) : 0);

async function rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb().rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}
const invoke = <T = unknown>(fn: string, body: Record<string, unknown>): Promise<T> => callFn<T>(fn, body);
async function upload(bucket: string, path: string, uri: string, contentType?: string) {
  const blob = await (await fetch(uri)).blob();
  const { error } = await sb().storage.from(bucket).upload(path, blob, { contentType: contentType || blob.type || 'image/jpeg', upsert: true });
  if (error) throw new Error(error.message);
  return path;
}

interface Data {
  role: Role | null;
  homeId: string | null;
  vendorId: string | null;
  homes: Home[];
  appliances: Appliance[];
  staff: Staff[];
  upcoming: Upcoming[];
  vendors: Vendor[];
  plan: PlanId | null;
  wallet: number;
  requests: ServiceRequest[];
  chat: ChatMessage[];
  completeness: Record<string, number>;
  offers: Record<string, string>; // request id -> open offer id (vendor)
  contact: Contact | null;
}

/** One home's chat, with short-lived links for photos and voice notes. */
async function loadChat(homeId: string, requests: ServiceRequest[]): Promise<ChatMessage[]> {
  const { data: msgs } = await sb().from('messages')
    .select('id, from_role, body, created_at, proposal_request_id, media_path, media_kind, media_seconds')
    .eq('home_id', homeId).order('created_at', { ascending: false }).limit(200);
  const rows = (msgs ?? []).reverse();
  const paths = rows.filter((m: any) => m.media_path).map((m: any) => m.media_path as string);
  const urls = new Map<string, string>();
  if (paths.length) {
    const { data } = await sb().storage.from('chat').createSignedUrls(paths, 6 * 3600);
    for (const u of data ?? []) if (u.path && u.signedUrl) urls.set(u.path, u.signedUrl);
  }
  const byId = new Map(requests.map((r) => [r.id, r]));
  return rows.map((m: any) => {
    const done = m.proposal_request_id && m.body.startsWith('Done') && byId.get(m.proposal_request_id)?.status === 'completed';
    return {
      id: String(m.id), from: m.from_role === 'family' ? 'family' : 'manager', text: m.body, at: fmtTime(m.created_at),
      proposalFor: !done && m.proposal_request_id ? m.proposal_request_id : undefined, doneFor: done ? m.proposal_request_id : undefined,
      media: m.media_kind ? { kind: m.media_kind, url: urls.get(m.media_path), seconds: m.media_seconds ?? undefined } : undefined,
    } as ChatMessage;
  });
}

const mediaPath = (homeId: string, kind: 'image' | 'audio') =>
  `${homeId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${kind === 'audio' ? 'm4a' : 'jpg'}`;
const nowLabel = () => new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }).toLowerCase();

const empty: Data = {
  role: null, homeId: null, vendorId: null, homes: [], appliances: [], staff: [], upcoming: [], vendors: [],
  plan: null, wallet: 0, requests: [], chat: [], completeness: {}, offers: {}, contact: null,
};

async function load(session: Session): Promise<Data> {
  const uid = session.user.id;
  const { data: profile } = await sb().from('profiles').select('role').eq('id', uid).single();
  const role = (profile?.role ?? 'family') as Role;
  const d: Data = { ...empty, role };

  const [{ data: homes }, { data: vendors }] = await Promise.all([
    sb().from('homes').select('id, tower, unit, plan, completeness, wallet_balance, created_at, societies(name, notes), residencies(kind, profiles(full_name))'),
    sb().from('vendors').select('id, name, person_name, trades, rating'),
  ]);
  d.homes = (homes ?? []).map((h: any) => ({
    id: h.id, unit: [h.tower, h.unit].filter(Boolean).join('-'), society: h.societies?.name ?? '',
    owners: h.residencies?.map((r: any) => r.profiles?.full_name).filter(Boolean).join(' & ') || 'Residents',
    plan: (h.plan ?? 'essential') as PlanId, memberSince: fmtDay(h.created_at), notes: h.societies?.notes ?? '',
  }));
  d.completeness = Object.fromEntries((homes ?? []).map((h: any) => [h.id, h.completeness]));
  d.vendors = (vendors ?? []).map((v: any) => ({ id: v.id, name: v.name, person: v.person_name, trade: (v.trades ?? []).join(', '), rating: Number(v.rating), jobsInSociety: 0 }));

  if (role === 'family') {
    const { data: res } = await sb().from('residencies').select('home_id').eq('profile_id', uid).is('ended_on', null).not('verified_at', 'is', null).limit(1).maybeSingle();
    d.homeId = res?.home_id ?? null;
    const home = (homes ?? []).find((h: any) => h.id === d.homeId);
    d.plan = (home?.plan ?? null) as PlanId | null;
    d.wallet = home?.wallet_balance ?? 0;
  }
  if (role === 'vendor') d.vendorId = await rpc<string | null>('my_vendor_id', {});

  const [{ data: assets }, { data: staff }, { data: tasks }, { data: bills }, { data: reqs }, { data: offers }] = await Promise.all([
    sb().from('assets').select('id, home_id, category, brand, model, capacity, manufactured_on, warranty_until, last_service_on, rooms(name)').is('retired_on', null),
    sb().from('staff').select('id, home_id, name, role, hours, monthly_salary').eq('active', true),
    sb().from('maintenance_tasks').select('id, home_id, asset_id, title, due_on').eq('status', 'pending').order('due_on').limit(50),
    sb().from('bills').select('id, home_id, kind, amount, due_on').is('paid_at', null).order('due_on').limit(20),
    sb().from('requests').select('*, request_events(label, at), bill_lines(label, amount)').neq('status', 'cancelled').order('created_at', { ascending: false }).limit(200),
    role === 'vendor' ? sb().from('job_offers').select('id, request_id').eq('status', 'offered') : Promise.resolve({ data: [] as any[] }),
  ]);

  const nextDue = new Map<string, string>();
  for (const t of tasks ?? []) if (t.asset_id && !nextDue.has(t.asset_id)) nextDue.set(t.asset_id, t.due_on);
  d.appliances = (assets ?? []).map((a: any) => ({
    id: a.id, homeId: a.home_id, name: [a.brand, a.model, a.capacity].filter(Boolean).join(' ') || a.category,
    room: a.rooms?.name ?? '—', ageYears: yearsSince(a.manufactured_on),
    warranty: a.warranty_until ? (new Date(a.warranty_until) > new Date() ? `Till ${fmtDay(a.warranty_until)}` : 'Expired') : 'Unknown',
    lastService: a.last_service_on ? fmtDay(a.last_service_on) : null,
    nextDue: nextDue.has(a.id) ? fmtDay(nextDue.get(a.id)!) : '—',
    overdue: nextDue.has(a.id) && new Date(nextDue.get(a.id)!) < new Date(),
  }));
  d.staff = (staff ?? []).map((s: any) => ({ id: s.id, homeId: s.home_id, name: s.name, role: s.role, hours: s.hours ?? '', salary: s.monthly_salary ?? 0 }));
  const today = new Date();
  d.upcoming = [
    ...(tasks ?? []).filter((t: any) => t.home_id === d.homeId).slice(0, 4).map((t: any) => {
      const overdue = new Date(t.due_on) < today;
      return { id: t.id, homeId: t.home_id, title: t.title, detail: overdue ? `Overdue since ${fmtDay(t.due_on)}` : `Due ${fmtDay(t.due_on)}`, action: 'Book' as const, urgent: overdue };
    }),
    ...(bills ?? []).filter((b: any) => b.home_id === d.homeId).slice(0, 2).map((b: any) => ({
      id: b.id, homeId: b.home_id, title: `${b.kind.replace(/_/g, ' ')}${b.amount ? ` · ₹${b.amount.toLocaleString('en-IN')}` : ''}`, detail: b.due_on ? `Due ${fmtDay(b.due_on)}` : 'Due soon', action: 'Pay' as const,
    })),
  ];

  d.requests = (reqs ?? []).map((r: any) => ({
    id: r.id, homeId: r.home_id, title: r.title,
    detail: r.status === 'awaiting_approval' && r.estimate ? `Fix proposed · est. ₹${r.estimate}` : r.detail || (r.ai_triage?.summary ?? ''),
    status: r.status as RequestStatus, category: r.category ?? undefined, createdAt: fmtDay(r.created_at),
    aiTriage: r.ai_triage ? `${r.ai_triage.category ?? ''} · ${r.ai_triage.likely_cause ?? ''}` : 'Awaiting triage',
    slaLabel: r.status === 'completed' ? 'Done' : slaLabel(r.sla_due_at),
    slaAtRisk: r.status !== 'completed' && new Date(r.sla_due_at).getTime() - Date.now() < 3600_000,
    vendorId: r.vendor_id ?? undefined, slot: fmtSlot(r.slot_start, r.slot_end), estimate: r.estimate ?? undefined,
    bill: r.bill_lines?.length ? r.bill_lines : undefined,
    timeline: (r.request_events ?? []).sort((a: any, b: any) => a.at.localeCompare(b.at)).map((e: any) => ({ label: e.label, at: fmtTime(e.at) })),
    jobStep: (r.job_step ?? undefined) as JobStep | undefined, rating: r.rating ?? undefined,
  }));
  d.offers = Object.fromEntries((offers ?? []).map((o: any) => [o.request_id, o.id]));

  if (d.homeId) {
    const [chat, contact] = await Promise.all([
      loadChat(d.homeId, d.requests),
      sb().rpc('home_contact', { p_home: d.homeId }).then((r) => (r.data as Contact | null) ?? null),
    ]);
    d.chat = chat;
    d.contact = contact;
  }
  return d;
}

export function LiveStoreProvider({ children, Ctx }: { children: React.ReactNode; Ctx: React.Context<Store | null> }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [d, setD] = useState<Data>(empty);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async () => {
    const { data } = await sb().auth.getSession();
    if (!data.session) { setD(empty); return; }
    setD(await load(data.session));
  }, []);

  // light reload: only the chat, so sending feels instant
  const homeIdRef = useRef<string | null>(null);
  homeIdRef.current = d.homeId;
  const reloadChat = useCallback(async () => {
    const h = homeIdRef.current;
    if (!h) return;
    const chat = await loadChat(h, []);
    setD((prev) => (prev.homeId === h ? { ...prev, chat: chat.map((m) => {
      const done = m.proposalFor && prev.requests.find((r) => r.id === m.proposalFor)?.status === 'completed' && m.text.startsWith('Done');
      return done ? { ...m, proposalFor: undefined, doneFor: m.proposalFor } : m;
    }) } : prev));
  }, []);
  const [chatTick, setChatTick] = useState(0);
  const [plans, setPlans] = useState<Plan[]>([]);
  useEffect(() => {
    sb().from('plans').select('*').eq('active', true).order('sort').then(({ data }) => {
      if (data?.length) setPlans(data.map((p: any) => ({
        id: p.id, name: p.name, description: p.tagline, pricePerMonth: p.price_month, benefits: p.benefits ?? [],
        highlight: p.highlight, autoApproveUpto: p.auto_approve_upto,
      })));
    });
  }, [session]);
  const chatTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pushLocal = (m: ChatMessage) => setD((prev) => ({ ...prev, chat: [...prev.chat, m] }));
  const markLocal = (id: string, patch: Partial<ChatMessage>) =>
    setD((prev) => ({ ...prev, chat: prev.chat.map((m) => (m.id === id ? { ...m, ...patch } : m)) }));

  const postChat = useCallback(async (homeId: string, text: string, media?: OutgoingMedia) => {
    let path: string | null = null;
    if (media) path = await upload('chat', mediaPath(homeId, media.kind), media.uri, media.kind === 'audio' ? 'audio/mp4' : 'image/jpeg');
    const { data, error } = await sb().rpc('send_chat', {
      p_home: homeId, p_body: text, p_media: path, p_kind: media?.kind ?? null, p_seconds: media?.seconds ?? null,
    });
    if (error) throw new Error(friendly(error.message));
    return data as { id: number; request_id: string | null };
  }, []);

  const sendOptimistic = useCallback(async (text: string, media?: OutgoingMedia) => {
    const h = homeIdRef.current;
    if (!h) return;
    const tmp = `tmp-${Date.now()}`;
    pushLocal({ id: tmp, from: 'family', text, at: nowLabel(), pending: true,
      media: media ? { kind: media.kind, url: media.uri, seconds: media.seconds } : undefined });
    try {
      const r = await postChat(h, text, media);
      markLocal(tmp, { pending: false });
      if (r.request_id) refresh().catch(() => {}); else reloadChat().catch(() => {});
    } catch (e) {
      markLocal(tmp, { pending: false, failed: true });
      throw e;
    }
  }, [postChat, reloadChat, refresh]);

  useEffect(() => {
    sb().auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      if (data.session) setD(await load(data.session).catch(() => empty));
      setReady(true);
    });
    const { data: sub } = sb().auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  // realtime: any change to my requests / messages / offers → debounced reload
  useEffect(() => {
    if (!session) return;
    const ch = sb().channel('tezhelp-live');
    for (const table of ['requests', 'messages', 'job_offers', 'maintenance_tasks']) {
      ch.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
        if (table === 'messages') {
          if (chatTimer.current) clearTimeout(chatTimer.current);
          chatTimer.current = setTimeout(() => { reloadChat().catch(() => {}); setChatTick((t) => t + 1); }, 150);
          return;
        }
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => { refresh().catch(() => {}); }, 400);
      });
    }
    ch.subscribe();
    if (Platform.OS !== 'web') registerPush(session.user.id).catch(() => {});
    return () => { sb().removeChannel(ch); };
  }, [session, refresh, reloadChat]);

  const requestById = useCallback((id: string) => d.requests.find((r) => r.id === id), [d.requests]);
  const after = async <T,>(p: Promise<T>) => { const v = await p; await refresh(); return v; };

  const finishPin = useCallback(async (tokenHash: string): Promise<Role> => {
    const { data, error } = await sb().auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' });
    if (error || !data.session) throw new Error(error?.message ?? 'Could not sign in');
    const loaded = await load(data.session);
    setD(loaded);
    return loaded.role ?? 'family';
  }, []);

  const value = useMemo<Store>(() => ({
    mode: 'live',
    ready,
    role: d.role,
    signedIn: !!session,
    homeId: d.homeId,
    vendorId: d.vendorId,
    homes: d.homes, appliances: d.appliances, staff: d.staff, upcoming: d.upcoming, vendors: d.vendors,
    plans: plans.length ? plans : PLANS, plan: d.plan, wallet: d.wallet, requests: d.requests, chat: d.chat, completeness: d.completeness,

    pinStatus: (phone) => callFn('pin-auth', { action: 'status', phone }),
    pinSignIn: async (phone, pin) => {
      const t = await callFn<{ email: string; token_hash: string }>('pin-auth', { action: 'sign_in', phone, pin });
      return finishPin(t.token_hash);
    },
    pinSignUp: async (phone, pin, fullName) => {
      const t = await callFn<{ email: string; token_hash: string }>('pin-auth', { action: 'sign_up', phone, pin, full_name: fullName });
      return finishPin(t.token_hash);
    },
    sendOtp: async (phone) => {
      const { error } = await sb().auth.signInWithOtp({ phone: toE164(phone) });
      if (error) throw new Error(error.message);
    },
    verifyOtp: async (phone, code) => {
      const { data, error } = await sb().auth.verifyOtp({ phone: toE164(phone), token: code, type: 'sms' });
      if (error || !data.session) throw new Error(error?.message ?? 'Could not verify code');
      const loaded = await load(data.session);
      setD(loaded);
      return loaded.role ?? 'family';
    },
    demoEnter: () => {},
    signOut: async () => { await sb().auth.signOut(); setD(empty); },

    searchSocieties: async (q) => {
      const term = q.trim().replace(/[,()%*\\]/g, ' ').replace(/\s+/g, ' ');
      const { data } = await sb().from('societies').select('id, name, locality, city, in_service, service_area')
        .or(`name.ilike.%${term}%,locality.ilike.%${term}%`).order('in_service', { ascending: false }).order('name').limit(10);
      return (data ?? []).map((x: any) => ({ id: x.id, name: x.name, locality: x.locality, city: x.city, inService: !!x.in_service, serviceArea: x.service_area }));
    },
    joinWaitlist: async (societyId) => { await rpc('join_waitlist', { p_society: societyId }); },
    createHome: (input) => after((async () => {
      const homeId = await rpc<string>('create_home', {
        p_society: input.societyId, p_tower: input.tower, p_unit: input.unit, p_bhk: input.bhk, p_kind: input.kind,
        p_adults: input.adults, p_kids: input.kids, p_pets: input.pets, p_rooms: input.rooms, p_consent: true,
      });
      if (input.items.length) await rpc('add_household_items', { p_home: homeId, p_items: input.items });
      await rpc('book_audit', { p_home: homeId, p_slot_start: input.auditSlot });
      return homeId;
    })()),

    setPlan: async (plan) => {
      if (!d.homeId) return;
      const r = await invoke<{ short_url: string }>('payments', { action: 'subscribe', home_id: d.homeId, plan });
      await WebBrowser.openBrowserAsync(r.short_url);
      await refresh();
    },
    addMoney: async (amount) => {
      if (!d.homeId) return;
      const r = await invoke<{ short_url: string }>('payments', { action: 'wallet_topup', home_id: d.homeId, amount });
      await WebBrowser.openBrowserAsync(r.short_url);
      await refresh();
    },
    approve: (id) => after(rpc('approve_request', { p_request: id })),
    rate: (id, rating) => after(rpc('rate_request', { p_request: id, p_rating: rating })),
    sendMessage: (text) => sendOptimistic(text),
    sendMedia: (m) => sendOptimistic('', m),
    contact: d.contact,
    chatTick,
    homeChat: async (homeId) => loadChat(homeId, d.requests),
    sendToHome: async (homeId, text, media) => { await postChat(homeId, text, media); setChatTick((t) => t + 1); },

    triage: (id) => after(invoke('ai-triage', { request_id: id })),
    proposeFix: (p) => after(rpc('propose_fix', {
      p_request: p.requestId, p_vendor: p.vendorId, p_slot_start: p.slotStart, p_slot_end: p.slotEnd, p_estimate: p.estimate, p_message: p.message,
    })),
    scheduleVisit: (requestId, slotStart) => after(rpc('schedule_visit', { p_request: requestId, p_slot_start: slotStart })),
    completeVisit: (requestId) => after(rpc('complete_visit', { p_request: requestId })),
    readLabel: async (homeId, uri) => {
      const path = await upload('labels', `${homeId}/${Date.now()}.jpg`, uri);
      const r = await invoke<{ label: any }>('read-label', { home_id: homeId, storage_path: path });
      return { fields: r.label, photoPath: path };
    },
    saveAsset: (a) => after((async () => {
      let roomId: string | null = null;
      if (a.roomName) {
        const { data } = await sb().from('rooms').select('id').eq('home_id', a.homeId).eq('name', a.roomName).maybeSingle();
        roomId = data?.id ?? null;
      }
      const { error } = await sb().from('assets').insert({
        home_id: a.homeId, room_id: roomId, category: a.category ?? 'other', brand: a.brand, model: a.model, serial: a.serial,
        capacity: a.capacity, manufactured_on: a.manufactured_on, last_service_on: a.lastServiceOn ?? null,
        label_photo_path: a.labelPhotoPath ?? null, notes: a.notes ?? '', ai_extracted: a,
      });
      if (error) throw new Error(error.message);
    })()),

    advanceJob: (id) => after((async () => {
      const offer = d.offers[id];
      if (offer) await rpc('respond_job_offer', { p_offer: offer, p_accept: true });
      else await rpc('advance_job', { p_request: id });
    })()),
    declineJob: (id) => after((async () => {
      const offer = d.offers[id];
      if (offer) await rpc('respond_job_offer', { p_offer: offer, p_accept: false });
    })()),
    submitJob: (id, total, beforeUri, afterUri) => after((async () => {
      for (const [kind, uri] of [['before', beforeUri], ['after', afterUri]] as const) {
        const path = await upload('proof', `${id}/${kind}-${Date.now()}.jpg`, uri);
        const { error } = await sb().from('proof_photos').insert({ request_id: id, kind, storage_path: path });
        if (error) throw new Error(error.message);
      }
      await rpc('submit_job', { p_request: id, p_lines: [{ label: 'Service', amount: total }] });
    })()),

    requestById,
    refresh,
  }), [d, ready, session, requestById, refresh, finishPin, sendOptimistic, postChat, chatTick, plans]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
