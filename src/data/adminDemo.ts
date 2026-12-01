import * as seed from './mock';
import type { AdminPlan, ServiceSociety, AdminApi, AdminRequest, AdminSociety, AdminUser, AdminVendor, AuditEntry, LedgerEntry, Payout, ServiceInterval, Setting, Subscription } from './adminTypes';
import type { PlanId, Role } from './types';

/** In-memory admin backend for demo mode. Same rules as the database: checks, then an audit entry. */

const now = () => new Date().toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const wait = (ms = 200) => new Promise((r) => setTimeout(r, ms));
const ME = 'u-admin';
let seq = 100;
const fail = (code: string): never => { throw new Error(code); };

const users: AdminUser[] = [
  { id: ME, name: 'Ops Admin (you)', phone: '919800000005', role: 'admin', suspended: false, createdAt: '1 Oct 2026', homes: [] },
  { id: 'u-priya', name: 'Priya Sharma', phone: '919800000003', role: 'manager', suspended: false, createdAt: '1 Oct 2026', homes: [] },
  { id: 'u-arjun', name: 'Arjun Rao', phone: '919800000006', role: 'manager', suspended: false, createdAt: '20 Nov 2026', homes: [] },
  { id: 'u-ananya', name: 'Ananya S.', phone: '919800000001', role: 'family', suspended: false, createdAt: '12 Oct 2026', homes: ['A-1204'] },
  { id: 'u-rahul', name: 'Rahul S.', phone: '919800000002', role: 'family', suspended: false, createdAt: '12 Oct 2026', homes: ['A-1204'] },
  { id: 'u-mehta', name: 'Vikram Mehta', phone: '919800000011', role: 'family', suspended: false, createdAt: '3 Nov 2026', homes: ['B-0703'] },
  { id: 'u-iyer', name: 'Lakshmi Iyer', phone: '919800000012', role: 'family', suspended: false, createdAt: '15 Oct 2026', homes: ['C-0402'] },
  { id: 'u-kapoor', name: 'Neha Kapoor', phone: '919800000013', role: 'family', suspended: false, createdAt: '8 Nov 2026', homes: ['A-0908'] },
  { id: 'u-ravi', name: 'Ravi (CoolCare)', phone: '910000000001', role: 'vendor', suspended: false, createdAt: '2 Oct 2026', homes: [] },
  { id: 'u-deepak', name: 'Deepak (Sharma Plumbing)', phone: '910000000002', role: 'vendor', suspended: false, createdAt: '2 Oct 2026', homes: [] },
];

const societies: AdminSociety[] = [
  { id: 'soc-lakeside', name: 'DLF Park Place', locality: 'Sector 54, Golf Course Road', city: 'Gurugram', pinCode: '', managerId: 'u-priya', managerName: 'Priya Sharma', homes: 4 },
  { id: 'soc-palm', name: 'M3M Golf Estate', locality: 'Sector 65, Golf Course Extension Road', city: 'Gurugram', pinCode: '', managerId: null, managerName: '—', homes: 0 },
];

const completeness: Record<string, number> = { 'h-a1204': 86, 'h-b0703': 41, 'h-c0402': 72, 'h-a0908': 35 };
const wallet: Record<string, number> = { 'h-a1204': 3240, 'h-b0703': -2450, 'h-c0402': 1200, 'h-a0908': 0 };
const homeManager: Record<string, string> = { 'h-a1204': 'u-priya', 'h-b0703': 'u-priya', 'h-c0402': 'u-priya', 'h-a0908': 'u-priya' };

const claims = [{ residencyId: 'res-new-1', homeUnit: 'C-0402', society: 'DLF Park Place', person: 'Karthik Iyer', phone: '919800000014', kind: 'family member', createdAt: '30 Nov 2026' }];

const requests: AdminRequest[] = seed.requests.map((r, i) => ({
  id: r.id, homeId: r.homeId, unit: seed.homes.find((h) => h.id === r.homeId)?.unit ?? '—', title: r.title, status: r.status,
  vendorId: r.vendorId ?? null, vendorName: seed.vendors.find((v) => v.id === r.vendorId)?.name ?? '—', estimate: r.estimate ?? null,
  slaDueAt: new Date(Date.now() + (r.slaAtRisk ? -30 : 240 + i * 60) * 60000).toISOString(), createdAt: r.createdAt, source: i === 3 ? 'whatsapp' : 'app',
}));

const vendors: AdminVendor[] = [
  ...seed.vendors.map((v, i) => ({ id: v.id, name: v.name, person: v.person, phone: `91000000000${i + 1}`, trades: v.trade.toLowerCase().split(/ & |, /), rating: v.rating, active: true, kyc: true, linked: i < 2, jobsDone: v.jobsInSociety })),
  { id: 'v-quickfix', name: 'QuickFix Electricals', person: 'Imran', phone: '910000000004', trades: ['electrical'], rating: 3.9, active: true, kyc: false, linked: false, jobsDone: 6 },
];

const payouts: Payout[] = [
  { id: 'po-1', vendorName: 'CoolCare Services', requestId: 'T-1042', amount: 594, status: 'paid', createdAt: '1 Dec 2026' },
  { id: 'po-2', vendorName: 'CleanPro', requestId: 'T-1033', amount: 2125, status: 'failed', createdAt: '29 Nov 2026' },
  { id: 'po-3', vendorName: 'Sharma Plumbing', requestId: 'T-1036', amount: 340, status: 'pending', createdAt: '30 Nov 2026' },
];
const subscriptions: Subscription[] = [
  { id: 's1', unit: 'A-1204', plan: 'plus', status: 'active', periodEnd: '31 Dec 2026' },
  { id: 's2', unit: 'C-0402', plan: 'plus', status: 'active', periodEnd: '14 Dec 2026' },
  { id: 's3', unit: 'B-0703', plan: 'essential', status: 'active', periodEnd: '2 Dec 2026' },
  { id: 's4', unit: 'A-0908', plan: 'essential', status: 'halted', periodEnd: '7 Dec 2026' },
];
const ledger: LedgerEntry[] = [
  { id: 'l3', unit: 'A-1204', amount: -699, reason: 'Job T-1042', at: '1 Dec, 6:05 pm' },
  { id: 'l2', unit: 'A-1204', amount: 2000, reason: 'Wallet top-up', at: '28 Nov, 9:10 am' },
  { id: 'l1', unit: 'B-0703', amount: -2450, reason: 'Job T-1031', at: '26 Nov, 5:40 pm' },
];

const settings: Setting[] = [
  { key: 'signups_open', value: true, description: 'New families can create homes', updatedAt: '1 Dec' },
  { key: 'whatsapp_auto_request', value: true, description: 'WhatsApp messages create requests automatically', updatedAt: '1 Dec' },
  { key: 'ai_auto_triage', value: true, description: 'Run AI triage on new requests automatically', updatedAt: '1 Dec' },
  { key: 'auto_payouts', value: true, description: 'Scheduler sends vendor payouts via RazorpayX', updatedAt: '1 Dec' },
  { key: 'platform_fee_pct', value: 15, description: 'TezHelp share of each job, in %; vendor gets the rest', updatedAt: '1 Dec' },
  { key: 'bill_cap_pct', value: 20, description: 'How far a vendor bill may exceed the approved estimate, in %', updatedAt: '1 Dec' },
  { key: 'offer_expiry_minutes', value: 15, description: 'Minutes a vendor has to accept a job offer', updatedAt: '1 Dec' },
  { key: 'sla_hours', value: { emergency: 1, today: 4, this_week: 48, routine: 72 }, description: 'Hours to propose a fix, by urgency', updatedAt: '1 Dec' },
  { key: 'banner', value: '', description: 'Message shown at the top of every app (empty = none)', updatedAt: '1 Dec' },
];
const intervals: ServiceInterval[] = [
  { category: 'ac', months: 6, label: 'AC service' }, { category: 'chimney', months: 6, label: 'Chimney cleaning' },
  { category: 'fridge', months: 12, label: 'Fridge service' }, { category: 'geyser', months: 12, label: 'Geyser descaling' },
  { category: 'inverter', months: 6, label: 'Inverter battery check' }, { category: 'pest_control', months: 3, label: 'Pest control' },
  { category: 'ro', months: 4, label: 'RO filter change' }, { category: 'washing_machine', months: 12, label: 'Washing machine service' },
  { category: 'water_tank', months: 6, label: 'Water tank cleaning' },
];
const auditLog: AuditEntry[] = [
  { id: 'a1', actor: 'Ops Admin', action: 'set setting', target: 'setting platform_fee_pct', details: 'from: 12 · to: 15', at: '28 Nov, 11:02 am' },
  { id: 'a0', actor: 'Ops Admin', action: 'create society', target: 'society DLF Park Place', details: '', at: '1 Oct, 10:00 am' },
];

const listeners = new Set<() => void>();
export const onDemoSettingsChange = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const demoBanner = () => String(settings.find((s) => s.key === 'banner')?.value ?? '');

const audit = (action: string, target: string, details: Record<string, unknown> = {}) => {
  auditLog.unshift({ id: `a${++seq}`, actor: 'Ops Admin', action: action.replace(/_/g, ' '), target, details: Object.entries(details).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' · '), at: now() });
};
const prices: Record<PlanId, number> = { essential: 2999, plus: 5999, family_office: 9999 };
const managerName = (id: string | null) => users.find((u) => u.id === id)?.name ?? 'Unassigned';
const user = (id: string) => users.find((u) => u.id === id) ?? fail('not_found');

const demoPlans: AdminPlan[] = seed.plans.map((p) => ({ id: p.id, name: p.name, tagline: p.description, price: p.pricePerMonth,
  benefits: p.benefits ?? [], autoApproveUpto: p.autoApproveUpto ?? 2000, highlight: !!p.highlight, active: true, members: p.id === 'plus' ? 2 : 1 }));
const demoAreas: ServiceSociety[] = [
  { id: 'soc-lakeside', name: 'DLF Park Place', locality: 'Sector 54', inService: true, homes: 4, waitlist: 0 },
  { id: 'soc-crest', name: 'DLF The Crest', locality: 'Sector 54', inService: true, homes: 0, waitlist: 0 },
  { id: 'soc-magnolias', name: 'DLF The Magnolias', locality: 'Sector 42', inService: true, homes: 0, waitlist: 0 },
  { id: 'soc-m3m', name: 'M3M Golf Estate', locality: 'Sector 65', inService: false, homes: 0, waitlist: 6 },
  { id: 'soc-nirvana', name: 'Nirvana Country', locality: 'Sector 50', inService: false, homes: 0, waitlist: 3 },
];

export const demoAdmin: AdminApi = {
  async plans() { await wait(); return demoPlans.map((p) => ({ ...p })); },
  async savePlan(p) { const x = demoPlans.find((d) => d.id === p.id); if (!x) fail('not_found'); Object.assign(x!, p); audit('save_plan', `plan ${p.name}`, { price: p.price }); },
  async serviceAreas(q) { await wait(); const t = (q ?? '').toLowerCase(); return demoAreas.filter((a) => (t ? `${a.name} ${a.locality}`.toLowerCase().includes(t) : a.inService)); },
  async setServiceArea(id, on) { const a = demoAreas.find((d) => d.id === id); if (a) { a.inService = on; audit(on ? 'open_society' : 'close_society', `society ${a.name}`, {}); } },
  async overview() {
    await wait();
    const open = requests.filter((r) => r.status !== 'completed' && r.status !== 'cancelled');
    const breached = open.filter((r) => new Date(r.slaDueAt) < new Date());
    const active = subscriptions.filter((s) => s.status === 'active');
    const byStatus: Record<string, number> = {};
    requests.forEach((r) => { byStatus[r.status] = (byStatus[r.status] ?? 0) + 1; });
    return {
      homes: seed.homes.length, societies: societies.length, families: users.filter((u) => u.role === 'family' && !u.suspended).length,
      managers: users.filter((u) => u.role === 'manager' && !u.suspended).length, vendors_active: vendors.filter((v) => v.active).length,
      suspended_users: users.filter((u) => u.suspended).length, pending_claims: claims.length, subscriptions_active: active.length,
      mrr: active.reduce((a, s) => a + prices[s.plan], 0), open_requests: open.length, sla_breached: breached.length,
      completed_30d: requests.filter((r) => r.status === 'completed').length + 17, gmv_30d: 38450, avg_rating_30d: 4.7,
      avg_completeness: Math.round(Object.values(completeness).reduce((a, b) => a + b, 0) / 4),
      payouts_pending: payouts.filter((p) => p.status === 'pending' || p.status === 'failed').length,
      payouts_pending_amount: payouts.filter((p) => p.status === 'pending' || p.status === 'failed').reduce((a, p) => a + p.amount, 0),
      by_status: byStatus,
      alerts: [
        ...breached.map((r) => ({ kind: 'sla' as const, text: `SLA breached: ${r.title} (${r.unit})`, ref: r.id })),
        ...payouts.filter((p) => p.status === 'failed').map((p) => ({ kind: 'payout' as const, text: `Payout failed: ${p.vendorName} · ₹${p.amount}`, ref: p.id })),
        ...vendors.filter((v) => v.active && v.rating < 4.2).map((v) => ({ kind: 'vendor' as const, text: `Low rating: ${v.name} (${v.rating})`, ref: v.id })),
        ...claims.map((c) => ({ kind: 'claim' as const, text: `Home claim waiting: ${c.person} for ${c.homeUnit}`, ref: c.residencyId })),
        ...Object.entries(wallet).filter(([, w]) => w < -2000).map(([id, w]) => ({ kind: 'wallet' as const, text: `Negative wallet: ${seed.homes.find((h) => h.id === id)?.unit} (₹${w})`, ref: id })),
      ],
    };
  },

  async users(q, role) {
    await wait();
    const s = q?.trim().toLowerCase() ?? '';
    return users.filter((u) => (!role || role === 'all' || u.role === role) && (!s || `${u.name} ${u.phone}`.toLowerCase().includes(s.replace(/^\+/, ''))));
  },
  async setRole(id, role) {
    if (id === ME && role !== 'admin') fail('cannot_demote_self');
    const u = user(id); const from = u.role; u.role = role; audit('set_role', `user ${u.name}`, { from, to: role });
  },
  async setSuspended(id, suspended, reason) {
    if (id === ME) fail('cannot_suspend_self');
    const u = user(id); u.suspended = suspended; audit(suspended ? 'suspend' : 'unsuspend', `user ${u.name}`, { reason: reason ?? '' });
  },
  async renameUser(id, name) { const u = user(id); u.name = name; audit('rename_user', `user ${id}`, { full_name: name }); },
  async resetPin(id) { const u = user(id); audit('reset_pin', `user ${u.name}`, {}); },
  async invite(phone, name, role, pin) {
    if (!/^\d{6}$/.test(pin)) fail('pin_must_be_6_digits');
    const d = phone.replace(/\D/g, ''); const p = d.length === 10 ? `91${d}` : d;
    if (p.length < 11) fail('invalid_phone');
    const existing = users.find((u) => u.phone === p);
    if (existing) { existing.role = role; existing.name = name || existing.name; }
    else users.unshift({ id: `u-${++seq}`, name, phone: p, role, suspended: false, createdAt: 'Today', homes: [] });
    audit('set_role', `user ${name}`, { to: role, invited: !existing });
  },

  async societies() { await wait(); return societies.map((s) => ({ ...s, managerName: managerName(s.managerId), homes: s.id === 'soc-lakeside' ? seed.homes.length : s.homes })); },
  async saveSociety(s) {
    if (!s.name.trim() || !s.city.trim()) fail('name_and_city_required');
    if (s.id) { const x = societies.find((y) => y.id === s.id) ?? fail('not_found'); Object.assign(x, s); audit('update_society', `society ${s.name}`, { manager: s.managerId }); }
    else { societies.push({ id: `soc-${++seq}`, ...s, managerName: '', homes: 0 }); audit('create_society', `society ${s.name}`); }
  },
  async homes(q) {
    await wait();
    const s = q?.trim().toLowerCase();
    const list = seed.homes.map((h) => ({
      id: h.id, unit: h.unit, societyId: 'soc-lakeside', society: h.society, plan: subscriptions.find((x) => x.unit === h.unit)?.plan ?? null,
      completeness: completeness[h.id] ?? 0, managerId: homeManager[h.id] ?? null, managerName: managerName(homeManager[h.id] ?? null), residents: h.owners,
      openRequests: requests.filter((r) => r.homeId === h.id && r.status !== 'completed' && r.status !== 'cancelled').length, wallet: wallet[h.id] ?? 0,
    }));
    return s ? list.filter((h) => `${h.unit} ${h.society} ${h.residents}`.toLowerCase().includes(s)) : list;
  },
  async assignManager(homeId, managerId) {
    const m = user(managerId); if (m.role !== 'manager' && m.role !== 'admin') fail('not_a_manager');
    homeManager[homeId] = managerId; audit('assign_manager', `home ${homeId}`, { manager: m.name });
  },
  async claims() { await wait(); return [...claims]; },
  async verifyClaim(id) {
    const i = claims.findIndex((c) => c.residencyId === id); if (i < 0) fail('invalid_state');
    const [c] = claims.splice(i, 1); users.push({ id: `u-${++seq}`, name: c.person, phone: c.phone, role: 'family', suspended: false, createdAt: 'Today', homes: [c.homeUnit] });
    audit('verify_claim', `residency ${c.person} → ${c.homeUnit}`);
  },
  async rejectClaim(id, reason) {
    const i = claims.findIndex((c) => c.residencyId === id); if (i < 0) fail('invalid_state');
    const [c] = claims.splice(i, 1); audit('reject_claim', `residency ${c.person} → ${c.homeUnit}`, { reason });
  },

  async requests(status) {
    await wait();
    return requests.filter((r) => !status || status === 'all' || (status === 'open' ? r.status !== 'completed' && r.status !== 'cancelled' : r.status === status));
  },
  async reassignVendor(id, vendorId) {
    const r = requests.find((x) => x.id === id) ?? fail('not_found');
    if (!['new', 'awaiting_approval', 'vendor_booked'].includes(r.status)) fail('invalid_state');
    const v = vendors.find((x) => x.id === vendorId && x.active) ?? fail('vendor_inactive');
    audit('reassign_vendor', `request ${id}`, { from: r.vendorName, to: v.name }); r.vendorId = v.id; r.vendorName = v.name;
  },
  async cancelRequest(id, reason) {
    const r = requests.find((x) => x.id === id) ?? fail('not_found');
    if (r.status === 'completed' || r.status === 'cancelled') fail('invalid_state');
    r.status = 'cancelled'; audit('cancel_request', `request ${id}`, { reason });
  },

  async vendors() { await wait(); return vendors.map((v) => ({ ...v })); },
  async saveVendor(v) {
    if (!v.name.trim()) fail('name_required');
    if (v.id) { const x = vendors.find((y) => y.id === v.id) ?? fail('not_found'); Object.assign(x, v); audit('update_vendor', `vendor ${v.name}`); }
    else { vendors.push({ id: `v-${++seq}`, ...v, rating: 0, active: true, kyc: false, linked: false, jobsDone: 0 }); audit('create_vendor', `vendor ${v.name}`); }
  },
  async setVendorStatus(id, p) {
    const v = vendors.find((x) => x.id === id) ?? fail('not_found');
    if (p.active !== undefined) v.active = p.active; if (p.kyc !== undefined) v.kyc = p.kyc;
    audit('vendor_status', `vendor ${v.name}`, p);
  },

  async payouts() { await wait(); return payouts.map((p) => ({ ...p })); },
  async subscriptions() { await wait(); return [...subscriptions]; },
  async ledger() { await wait(); return [...ledger]; },
  async walletAdjust(homeId, amount, reason) {
    if (!amount || Math.abs(amount) > 100000) fail('amount_out_of_range');
    if (reason.trim().length < 3) fail('reason_required');
    wallet[homeId] = (wallet[homeId] ?? 0) + amount;
    ledger.unshift({ id: `l${++seq}`, unit: seed.homes.find((h) => h.id === homeId)?.unit ?? homeId, amount, reason: `Adjustment: ${reason}`, at: now() });
    audit('wallet_adjust', `home ${seed.homes.find((h) => h.id === homeId)?.unit ?? homeId}`, { amount, reason });
  },
  async setPayoutStatus(id, status) {
    const p = payouts.find((x) => x.id === id) ?? fail('not_found');
    if (p.status === 'paid') fail('invalid_state');
    const from = p.status; p.status = status; audit(status === 'pending' ? 'retry_payout' : 'mark_payout_paid', `payout ${p.vendorName} ₹${p.amount}`, { from });
  },

  async settings() { await wait(); return settings.map((s) => ({ ...s })); },
  async setSetting(key, value) {
    const s = settings.find((x) => x.key === key) ?? fail('unknown_setting');
    if (typeof s.value !== typeof value) fail('wrong_type');
    if ((key === 'platform_fee_pct' || key === 'bill_cap_pct') && (Number(value) < 0 || Number(value) > 50)) fail('out_of_range');
    if (key === 'offer_expiry_minutes' && (Number(value) < 5 || Number(value) > 240)) fail('out_of_range');
    audit('set_setting', `setting ${key}`, { from: s.value, to: value }); s.value = value; s.updatedAt = 'just now';
    listeners.forEach((fn) => fn());
  },
  async intervals() { await wait(); return intervals.map((i) => ({ ...i })); },
  async setInterval(category, months, label) {
    if (months < 1 || months > 60) fail('out_of_range');
    const x = intervals.find((i) => i.category === category);
    if (x) Object.assign(x, { months, label }); else intervals.push({ category, months, label });
    audit('set_service_interval', `service ${category}`, { months, label });
  },
  async audit() { await wait(); return [...auditLog]; },
};

export type { Role };
