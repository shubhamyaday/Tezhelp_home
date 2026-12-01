import { useState } from 'react';
import { View } from 'react-native';
import { AdminShell, Input, ListCard, ListRow, Loading, Search, Status, Toggle } from '@/components/admin';
import { Button, Card, Pill, Row, Text } from '@/components/ui';
import { adminApi, useAction, useLoad } from '@/data/admin';
import type { AdminVendor } from '@/data/adminTypes';
import { color } from '@/theme/tokens';

const EMPTY = { name: '', person: '', phone: '', trades: '' };

export default function Vendors() {
  const list = useLoad(() => adminApi.vendors());
  const act = useAction();
  const [q, setQ] = useState('');
  const [form, setForm] = useState<typeof EMPTY & { id?: string }>(EMPTY);
  const [show, setShow] = useState(false);

  const doAct = async (key: string, fn: () => Promise<unknown>, done: string) => { if (await act.run(key, fn, done)) list.reload(); };
  const edit = (v: AdminVendor) => { setForm({ id: v.id, name: v.name, person: v.person, phone: v.phone, trades: v.trades.join(', ') }); setShow(true); };
  const s = q.trim().toLowerCase();
  const rows = (list.data ?? []).filter((v) => !s || `${v.name} ${v.person} ${v.trades.join(' ')}`.toLowerCase().includes(s));

  return (
    <AdminShell active="vendors" title="Vendors" subtitle="Who can receive jobs. Inactive vendors get no offers and lose app access."
      actions={<Button label="+ Add vendor" size="m" onPress={() => { setForm(EMPTY); setShow(true); }} />}>
      {show ? (
        <Card style={{ gap: 12 }}>
          <Text variant="bodyStrong">{form.id ? `Edit ${form.name}` : 'Add a vendor'}</Text>
          <Row style={{ flexWrap: 'wrap', gap: 12 }}>
            <Input label="Business name" value={form.name} onChangeText={(name) => setForm({ ...form, name })} />
            <Input label="Contact person" value={form.person} onChangeText={(person) => setForm({ ...form, person })} />
            <Input label="Mobile (their app login)" keyboardType="phone-pad" value={form.phone} onChangeText={(phone) => setForm({ ...form, phone })} />
            <Input label="Trades, comma separated" placeholder="ac, fridge, geyser" value={form.trades} onChangeText={(trades) => setForm({ ...form, trades })} />
          </Row>
          <Text variant="meta" tone={color.muted}>If someone has already signed in with this mobile number, their account is linked to this vendor automatically.</Text>
          <Row style={{ gap: 8 }}>
            <Button label="Save vendor" size="m" disabled={!form.name.trim()} loading={act.busy === 'save'}
              onPress={() => doAct('save', async () => {
                const d = form.phone.replace(/\D/g, '');
                await adminApi.saveVendor({ id: form.id, name: form.name.trim(), person: form.person.trim(), phone: d.length === 10 ? `91${d}` : d, trades: form.trades.split(',').map((t) => t.trim().toLowerCase().replace(/\s+/g, '_')).filter(Boolean) });
                setShow(false);
              }, `${form.name} saved.`)} />
            <Button label="Cancel" kind="secondary" size="m" onPress={() => setShow(false)} />
          </Row>
        </Card>
      ) : null}

      <Search value={q} onChange={setQ} placeholder="Search name or trade" />
      <Status error={act.error} notice={act.notice} />
      <Loading loading={list.loading && !list.data} error={list.error} onRetry={list.reload} />
      {list.data ? (
        <ListCard title="Vendors" count={rows.length} empty="No vendors match.">
          {rows.map((v) => (
            <ListRow key={v.id}>
              <View style={{ flex: 1, minWidth: 180 }}>
                <Text variant="smallStrong" style={{ fontSize: 14 }}>{v.name}</Text>
                <Text variant="meta" tone={color.muted}>{v.person} · {v.phone ? `+${v.phone}` : 'no phone'} · {v.trades.join(', ').replace(/_/g, ' ')}</Text>
              </View>
              <Text variant="smallStrong" tone={v.rating && v.rating < 4.2 ? color.saffron700 : color.ink} style={{ width: 54 }}>{v.rating ? `${v.rating} ★` : 'new'}</Text>
              <Text variant="meta" tone={color.ink2} style={{ width: 70 }}>{v.jobsDone} jobs</Text>
              {v.linked ? <Pill label="App linked" bg={color.teal50} fg={color.teal900} /> : <Pill label="No login yet" bg={color.stone} fg={color.ink2} />}
              <Row style={{ gap: 6 }}>
                <Text variant="meta" tone={color.ink2}>KYC</Text>
                <Toggle label={`KYC verified for ${v.name}`} value={v.kyc} onChange={(kyc) => doAct(`kyc-${v.id}`, () => adminApi.setVendorStatus(v.id, { kyc }), `${v.name} KYC ${kyc ? 'verified' : 'unverified'}.`)} />
              </Row>
              <Row style={{ gap: 6 }}>
                <Text variant="meta" tone={color.ink2}>Active</Text>
                <Toggle label={`${v.name} active`} value={v.active} onChange={(active) => doAct(`act-${v.id}`, () => adminApi.setVendorStatus(v.id, { active }), `${v.name} ${active ? 'activated' : 'deactivated'}.`)} />
              </Row>
              <Button label="Edit" kind="secondary" size="m" onPress={() => edit(v)} />
            </ListRow>
          ))}
        </ListCard>
      ) : null}
    </AdminShell>
  );
}
