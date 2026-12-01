import { callFn, supabase } from '@/lib/supabase';
import type { AdminApi, AdminHome, AdminRequest } from './adminTypes';
import type { Role } from './types';

/** Admin console on Supabase: reads through RLS (admins see everything), writes through admin_* RPCs. */

const sb = () => supabase!;
const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const unitOf = (h: any) => (h ? [h.tower, h.unit].filter(Boolean).join('-') : '—');

async function rpc<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await sb().rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}
async function rows<T = any>(p: PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data ?? [];
}

const planMembers = async () => {
  const subs = await rows(sb().from('subscriptions').select('plan').eq('status', 'active'));
  const m: Record<string, number> = {};
  for (const s of subs) m[s.plan] = (m[s.plan] ?? 0) + 1;
  return m;
};

export const liveAdmin: AdminApi = {
  async plans() {
    const [list, members] = await Promise.all([rows(sb().from('plans').select('*').order('sort')), planMembers()]);
    return list.map((p: any) => ({ id: p.id, name: p.name, tagline: p.tagline, price: p.price_month, benefits: p.benefits ?? [],
      autoApproveUpto: p.auto_approve_upto, highlight: p.highlight, active: p.active, members: members[p.id] ?? 0 }));
  },
  savePlan: (p) => rpc('admin_save_plan', { p_id: p.id, p_name: p.name, p_tagline: p.tagline, p_price: p.price, p_benefits: p.benefits,
    p_auto_approve: p.autoApproveUpto, p_highlight: p.highlight, p_active: p.active }),
  async serviceAreas(q) {
    let query = sb().from('societies').select('id, name, locality, in_service, homes(count), waitlist(count)').order('in_service', { ascending: false }).order('name').limit(60);
    const t = (q ?? '').trim().replace(/[,()%*\\]/g, ' ');
    query = t ? query.or(`name.ilike.%${t}%,locality.ilike.%${t}%`) : query.eq('in_service', true);
    return (await rows(query)).map((s: any) => ({ id: s.id, name: s.name, locality: s.locality, inService: s.in_service,
      homes: s.homes?.[0]?.count ?? 0, waitlist: s.waitlist?.[0]?.count ?? 0 }));
  },
  setServiceArea: (id, on) => rpc('admin_set_service_area', { p_society: id, p_on: on }),
  overview: () => rpc('admin_overview'),

  async users(q, role) {
    let query = sb().from('profiles').select('id, full_name, phone, role, suspended_at, created_at, residencies(ended_on, homes(tower, unit))').order('created_at', { ascending: false }).limit(500);
    if (role && role !== 'all') query = query.eq('role', role);
    if (q?.trim()) query = query.or(`full_name.ilike.%${q.trim()}%,phone.ilike.%${q.replace(/\D/g, '') || q.trim()}%`);
    return (await rows(query)).map((p: any) => ({
      id: p.id, name: p.full_name || '(no name)', phone: p.phone ?? '', role: p.role as Role, suspended: !!p.suspended_at,
      createdAt: day(p.created_at), homes: (p.residencies ?? []).filter((r: any) => !r.ended_on).map((r: any) => unitOf(r.homes)),
    }));
  },
  setRole: (userId, role) => rpc('admin_set_role', { p_user: userId, p_role: role }),
  async setSuspended(userId, suspended, reason) {
    await callFn('admin-users', { action: suspended ? 'suspend' : 'unsuspend', user_id: userId, reason });
  },
  renameUser: (userId, name) => rpc('admin_update_profile', { p_user: userId, p_full_name: name }),
  async invite(phone, name, role, pin) {
    await callFn('admin-users', { action: 'invite', phone, full_name: name, role, pin });
  },
  async resetPin(userId, pin) {
    await callFn('admin-users', { action: 'reset_pin', user_id: userId, pin });
  },

  async societies() {
    const list = await rows(sb().from('societies').select('id, name, locality, city, pin_code, manager_id, homes(count)').order('name'));
    const ids = [...new Set(list.map((s: any) => s.manager_id).filter(Boolean))];
    const managers = ids.length ? await rows(sb().from('profiles').select('id, full_name').in('id', ids)) : [];
    return list.map((s: any) => ({
      id: s.id, name: s.name, locality: s.locality, city: s.city, pinCode: s.pin_code ?? '', managerId: s.manager_id,
      managerName: managers.find((m: any) => m.id === s.manager_id)?.full_name ?? '—', homes: s.homes?.[0]?.count ?? 0,
    }));
  },
  saveSociety: (s) => rpc('admin_save_society', { p_id: s.id ?? null, p_name: s.name, p_locality: s.locality, p_city: s.city, p_pin: s.pinCode || null, p_manager: s.managerId }),

  async homes(q) {
    const [list, open, managers] = await Promise.all([
      rows(sb().from('homes').select('id, tower, unit, plan, completeness, wallet_balance, manager_id, society_id, societies(name), residencies(ended_on, verified_at, profiles(full_name))').order('created_at', { ascending: false }).limit(1000)),
      rows(sb().from('requests').select('home_id').not('status', 'in', '(completed,cancelled)')),
      rows(sb().from('profiles').select('id, full_name').in('role', ['manager', 'admin'])),
    ]);
    const out: AdminHome[] = list.map((h: any) => ({
      id: h.id, unit: unitOf(h), societyId: h.society_id, society: h.societies?.name ?? '—', plan: h.plan, completeness: h.completeness,
      managerId: h.manager_id, managerName: managers.find((m: any) => m.id === h.manager_id)?.full_name ?? 'Unassigned',
      residents: (h.residencies ?? []).filter((r: any) => !r.ended_on && r.verified_at).map((r: any) => r.profiles?.full_name || 'Resident').join(', ') || '—',
      openRequests: open.filter((r: any) => r.home_id === h.id).length, wallet: h.wallet_balance,
    }));
    const s = q?.trim().toLowerCase();
    return s ? out.filter((h) => `${h.unit} ${h.society} ${h.residents}`.toLowerCase().includes(s)) : out;
  },
  assignManager: async (homeId, managerId) => { await rpc('admin_assign_manager', { p_home: homeId, p_manager: managerId }); },
  async claims() {
    return (await rows(sb().from('residencies').select('id, kind, created_at, homes(tower, unit, societies(name)), profiles(full_name, phone)').is('verified_at', null).is('ended_on', null).order('created_at'))).map((r: any) => ({
      residencyId: r.id, homeUnit: unitOf(r.homes), society: r.homes?.societies?.name ?? '', person: r.profiles?.full_name || '(no name)',
      phone: r.profiles?.phone ?? '', kind: r.kind.replace(/_/g, ' '), createdAt: day(r.created_at),
    }));
  },
  verifyClaim: (id) => rpc('admin_verify_residency', { p_residency: id }),
  rejectClaim: (id, reason) => rpc('admin_reject_residency', { p_residency: id, p_reason: reason }),

  async requests(status) {
    let query = sb().from('requests').select('id, home_id, title, status, vendor_id, estimate, sla_due_at, created_at, source, homes(tower, unit), vendors(name)').order('created_at', { ascending: false }).limit(500);
    if (status === 'open') query = query.not('status', 'in', '(completed,cancelled)');
    else if (status && status !== 'all') query = query.eq('status', status);
    return (await rows(query)).map((r: any): AdminRequest => ({
      id: r.id, homeId: r.home_id, unit: unitOf(r.homes), title: r.title, status: r.status, vendorId: r.vendor_id, vendorName: r.vendors?.name ?? '—',
      estimate: r.estimate, slaDueAt: r.sla_due_at, createdAt: when(r.created_at), source: r.source,
    }));
  },
  reassignVendor: (requestId, vendorId) => rpc('admin_reassign_vendor', { p_request: requestId, p_vendor: vendorId }),
  cancelRequest: (requestId, reason) => rpc('admin_cancel_request', { p_request: requestId, p_reason: reason }),

  async vendors() {
    const [list, done] = await Promise.all([
      rows(sb().from('vendors').select('id, name, person_name, phone, trades, rating, active, kyc_verified_at, profile_id').order('name')),
      rows(sb().from('requests').select('vendor_id').eq('status', 'completed')),
    ]);
    return list.map((v: any) => ({
      id: v.id, name: v.name, person: v.person_name, phone: v.phone ?? '', trades: v.trades ?? [], rating: Number(v.rating),
      active: v.active, kyc: !!v.kyc_verified_at, linked: !!v.profile_id, jobsDone: done.filter((d: any) => d.vendor_id === v.id).length,
    }));
  },
  saveVendor: async (v) => { await rpc('admin_save_vendor', { p_id: v.id ?? null, p_name: v.name, p_person: v.person, p_phone: v.phone || null, p_trades: v.trades }); },
  setVendorStatus: (id, p) => rpc('admin_set_vendor_status', { p_vendor: id, p_active: p.active ?? null, p_kyc: p.kyc ?? null }),

  async payouts() {
    return (await rows(sb().from('payouts').select('id, request_id, amount, status, created_at, vendors(name)').order('created_at', { ascending: false }).limit(300))).map((p: any) => ({
      id: p.id, vendorName: p.vendors?.name ?? '—', requestId: p.request_id, amount: p.amount, status: p.status, createdAt: day(p.created_at),
    }));
  },
  async subscriptions() {
    return (await rows(sb().from('subscriptions').select('id, plan, status, current_period_end, homes(tower, unit)').order('created_at', { ascending: false }).limit(300))).map((s: any) => ({
      id: s.id, unit: unitOf(s.homes), plan: s.plan, status: s.status, periodEnd: s.current_period_end ? day(s.current_period_end) : null,
    }));
  },
  async ledger() {
    return (await rows(sb().from('wallet_ledger').select('id, amount, reason, created_at, homes(tower, unit)').order('created_at', { ascending: false }).limit(300))).map((l: any) => ({
      id: String(l.id), unit: unitOf(l.homes), amount: l.amount, reason: l.reason, at: when(l.created_at),
    }));
  },
  walletAdjust: (homeId, amount, reason) => rpc('admin_wallet_adjust', { p_home: homeId, p_amount: amount, p_reason: reason }),
  setPayoutStatus: (id, status) => rpc('admin_set_payout_status', { p_payout: id, p_status: status }),

  async settings() {
    return (await rows(sb().from('app_settings').select('key, value, description, updated_at').order('key'))).map((s: any) => ({
      key: s.key, value: s.value, description: s.description, updatedAt: when(s.updated_at),
    }));
  },
  setSetting: (key, value) => rpc('admin_set_setting', { p_key: key, p_value: value }),
  intervals: async () => rows(sb().from('service_intervals').select('category, months, label').order('category')),
  setInterval: (category, months, label) => rpc('admin_set_service_interval', { p_category: category, p_months: months, p_label: label }),

  async audit() {
    const list = await rows(sb().from('admin_audit_log').select('id, actor, action, target_type, target_id, details, at').order('at', { ascending: false }).limit(300));
    const ids = [...new Set(list.map((a: any) => a.actor).filter(Boolean))];
    const people = ids.length ? await rows(sb().from('profiles').select('id, full_name').in('id', ids)) : [];
    return list.map((a: any) => ({
      id: String(a.id), actor: people.find((p: any) => p.id === a.actor)?.full_name || 'Admin', action: a.action.replace(/_/g, ' '),
      target: `${a.target_type} ${a.target_id ?? ''}`.trim(), details: Object.entries(a.details ?? {}).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' · '),
      at: when(a.at),
    }));
  },
};
