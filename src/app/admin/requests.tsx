import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { AdminShell, Chips, Input, ListCard, ListRow, Loading, Search, Status } from '@/components/admin';
import { Button, Pill, Row, Text, inr } from '@/components/ui';
import { adminApi, useAction, useLoad } from '@/data/admin';
import { color } from '@/theme/tokens';

const FILTERS = [
  { value: 'open', label: 'Open' }, { value: 'new', label: 'New' }, { value: 'awaiting_approval', label: 'Awaiting family' },
  { value: 'vendor_booked', label: 'Vendor booked' }, { value: 'in_progress', label: 'In progress' }, { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' }, { value: 'all', label: 'All' },
];
const PILL: Record<string, [string, string, string]> = {
  new: ['New', color.saffron50, color.saffron800], awaiting_approval: ['Awaiting family', color.stone, color.ink2],
  vendor_booked: ['Vendor booked', color.teal50, color.teal900], in_progress: ['In progress', color.blue50, color.blue800],
  completed: ['Completed', color.ink, '#fff'], cancelled: ['Cancelled', color.stone, color.muted],
};
const sla = (iso: string) => {
  const m = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  return m < 0 ? { text: `${Math.ceil(-m / 60)}h overdue`, late: true } : { text: m < 60 ? `${m}m left` : `${Math.round(m / 60)}h left`, late: false };
};

export default function Requests() {
  const params = useLocalSearchParams<{ status?: string }>();
  const [status, setStatus] = useState(params.status ?? 'open');
  const [q, setQ] = useState('');
  const list = useLoad(() => adminApi.requests(status), [status]);
  const vendors = useLoad(() => adminApi.vendors());
  const act = useAction();
  const [open, setOpen] = useState<string | null>(null);
  const [reason, setReason] = useState('');

  const doAct = async (key: string, fn: () => Promise<unknown>, done: string) => { if (await act.run(key, fn, done)) list.reload(); };
  const s = q.trim().toLowerCase();
  const rows = (list.data ?? []).filter((r) => !s || `${r.id} ${r.unit} ${r.title} ${r.vendorName}`.toLowerCase().includes(s));
  const activeVendors = (vendors.data ?? []).filter((v) => v.active).map((v) => ({ value: v.id, label: `${v.name} (${v.rating || 'new'})` }));

  return (
    <AdminShell active="requests" title="Requests" subtitle="Every request across all homes. Step in when the manager or a vendor is stuck.">
      <Chips label="Status" options={FILTERS} value={status} onChange={(v) => { setStatus(v); setOpen(null); }} />
      <Search value={q} onChange={setQ} placeholder="Search ID, unit, title or vendor" />
      <Status error={act.error} notice={act.notice} />
      <Loading loading={list.loading && !list.data} error={list.error} onRetry={list.reload} />
      {list.data ? (
        <ListCard title="Requests" count={rows.length} empty="No requests in this view.">
          {rows.map((r) => {
            const live = r.status !== 'completed' && r.status !== 'cancelled';
            const t = sla(r.slaDueAt);
            const canReassign = ['new', 'awaiting_approval', 'vendor_booked'].includes(r.status);
            return (
              <ListRow key={r.id} selected={open === r.id} onPress={live ? () => { setOpen(open === r.id ? null : r.id); setReason(''); } : undefined}
                expanded={
                  <>
                    {canReassign ? (
                      <View style={{ gap: 6 }}>
                        <Text variant="meta" tone={color.ink2}>Reassign vendor (sends a fresh offer if already booked)</Text>
                        <Chips label="Vendor" options={activeVendors} value={r.vendorId}
                          onChange={(v) => v !== r.vendorId && doAct(`ven-${r.id}`, () => adminApi.reassignVendor(r.id, v), `${r.id} reassigned.`)} />
                      </View>
                    ) : <Text variant="small" tone={color.ink2}>Work has started, so the vendor can't be changed. Cancel only if the family agrees.</Text>}
                    <Row style={{ flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
                      <Input label="Reason to cancel (shown in the timeline)" value={reason} onChangeText={setReason} />
                      <Button label="Cancel request" kind="dark" size="m" disabled={reason.trim().length < 3} loading={act.busy === `can-${r.id}`}
                        onPress={() => doAct(`can-${r.id}`, () => adminApi.cancelRequest(r.id, reason.trim()), `${r.id} cancelled.`)} />
                    </Row>
                  </>
                }>
                <Text variant="meta" tone={color.muted} style={{ width: 56 }}>{r.id}</Text>
                <View style={{ flex: 1, minWidth: 180 }}>
                  <Text variant="smallStrong" style={{ fontSize: 14 }}>{r.title}</Text>
                  <Text variant="meta" tone={color.muted}>{r.unit} · {r.createdAt} · via {r.source}</Text>
                </View>
                <Text variant="meta" tone={color.ink2} style={{ width: 130 }}>{r.vendorName}</Text>
                <Text variant="meta" tone={color.ink2} style={{ width: 60 }}>{r.estimate ? inr(r.estimate) : '—'}</Text>
                <Text variant="meta" tone={live && t.late ? color.saffron700 : color.muted} style={{ width: 80 }}>{live ? t.text : ''}</Text>
                <Pill label={PILL[r.status][0]} bg={PILL[r.status][1]} fg={PILL[r.status][2]} />
              </ListRow>
            );
          })}
        </ListCard>
      ) : null}
    </AdminShell>
  );
}
