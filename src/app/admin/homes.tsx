import { useState } from 'react';
import { View } from 'react-native';
import { AdminShell, Chips, Input, ListCard, ListRow, Loading, Search, Status } from '@/components/admin';
import { Button, Card, Pill, Row, Text, inr } from '@/components/ui';
import { adminApi, useAction, useLoad } from '@/data/admin';
import type { AdminSociety } from '@/data/adminTypes';
import { color } from '@/theme/tokens';

type Tab = 'homes' | 'societies' | 'claims';
const EMPTY_SOC = { name: '', locality: '', city: 'Bengaluru', pinCode: '', managerId: null as string | null };

export default function Homes() {
  const [tab, setTab] = useState<Tab>('homes');
  const [q, setQ] = useState('');
  const homes = useLoad(() => adminApi.homes(q), [q]);
  const socs = useLoad(() => adminApi.societies());
  const claims = useLoad(() => adminApi.claims());
  const managers = useLoad(async () => (await adminApi.users('', 'all')).filter((u) => (u.role === 'manager' || u.role === 'admin') && !u.suspended));
  const act = useAction();
  const [open, setOpen] = useState<string | null>(null);
  const [adj, setAdj] = useState({ amount: '', reason: '' });
  const [soc, setSoc] = useState<typeof EMPTY_SOC & { id?: string }>(EMPTY_SOC);
  const [socForm, setSocForm] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  const managerOpts = (managers.data ?? []).map((m) => ({ value: m.id, label: m.name }));
  const reloadAll = () => { homes.reload(); socs.reload(); claims.reload(); };
  const doAct = async (key: string, fn: () => Promise<unknown>, done: string) => { if (await act.run(key, fn, done)) reloadAll(); };
  const editSoc = (s: AdminSociety) => { setSoc({ id: s.id, name: s.name, locality: s.locality, city: s.city, pinCode: s.pinCode, managerId: s.managerId }); setSocForm(true); };

  return (
    <AdminShell active="homes" title="Homes & societies" subtitle="Every home profile, the societies they belong to, and who looks after them">
      <Chips label="Section" value={tab} onChange={(t) => { setTab(t); setOpen(null); }} options={[
        { value: 'homes', label: `Homes${homes.data ? ` (${homes.data.length})` : ''}` },
        { value: 'societies', label: `Societies${socs.data ? ` (${socs.data.length})` : ''}` },
        { value: 'claims', label: `Claims to verify${claims.data ? ` (${claims.data.length})` : ''}` },
      ]} />
      <Status error={act.error} notice={act.notice} />

      {tab === 'homes' ? (
        <>
          <Search value={q} onChange={setQ} placeholder="Search unit, society or resident" />
          <Loading loading={homes.loading && !homes.data} error={homes.error} onRetry={homes.reload} />
          {homes.data ? (
            <ListCard title="Homes, least complete first" count={homes.data.length} empty="No homes match.">
              {[...homes.data].sort((a, b) => a.completeness - b.completeness).map((h) => (
                <ListRow key={h.id} selected={open === h.id} onPress={() => { setOpen(open === h.id ? null : h.id); setAdj({ amount: '', reason: '' }); }}
                  expanded={
                    <>
                      <View style={{ gap: 6 }}>
                        <Text variant="meta" tone={color.ink2}>Home manager</Text>
                        <Chips label="Assign manager" options={managerOpts} value={h.managerId}
                          onChange={(m) => m !== h.managerId && doAct(`mgr-${h.id}`, () => adminApi.assignManager(h.id, m), `${h.unit} moved to ${managerOpts.find((o) => o.value === m)?.label}.`)} />
                      </View>
                      <Row style={{ flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
                        <Input label="Wallet adjustment (₹, minus to debit)" keyboardType="numbers-and-punctuation" placeholder="e.g. 500 or -200" value={adj.amount} onChangeText={(amount) => setAdj({ ...adj, amount: amount.replace(/[^\d-]/g, '') })} />
                        <Input label="Reason" placeholder="e.g. goodwill refund for late vendor" value={adj.reason} onChangeText={(reason) => setAdj({ ...adj, reason })} />
                        <Button label="Apply" kind="secondary" size="m" disabled={!Number(adj.amount) || adj.reason.trim().length < 3} loading={act.busy === `wal-${h.id}`}
                          onPress={() => doAct(`wal-${h.id}`, () => adminApi.walletAdjust(h.id, Number(adj.amount), adj.reason.trim()), `Wallet for ${h.unit} adjusted by ${inr(Number(adj.amount))}.`)} />
                      </Row>
                    </>
                  }>
                  <View style={{ flex: 1, minWidth: 150 }}>
                    <Text variant="smallStrong" style={{ fontSize: 14 }}>{h.unit} · {h.society}</Text>
                    <Text variant="meta" tone={color.muted}>{h.residents}</Text>
                  </View>
                  <View style={{ width: 140 }}>
                    <Text variant="meta" tone={h.completeness < 60 ? color.saffron700 : color.teal700}>Profile {h.completeness}%</Text>
                    <View style={{ height: 6, borderRadius: 3, backgroundColor: color.stone, marginTop: 4 }}>
                      <View style={{ width: `${h.completeness}%`, height: 6, borderRadius: 3, backgroundColor: h.completeness < 60 ? color.saffron600 : color.teal700 }} />
                    </View>
                  </View>
                  <Text variant="meta" tone={color.ink2} style={{ width: 110 }}>{h.managerName}</Text>
                  <Text variant="meta" tone={color.ink2} style={{ width: 70 }}>{h.openRequests} open</Text>
                  <Text variant="smallStrong" tone={h.wallet < 0 ? color.saffron700 : color.ink} style={{ width: 80, textAlign: 'right' }}>{inr(h.wallet)}</Text>
                  {h.plan ? <Pill label={h.plan.replace('_', ' ')} bg={color.teal50} fg={color.teal900} /> : <Pill label="no plan" bg={color.stone} fg={color.ink2} />}
                </ListRow>
              ))}
            </ListCard>
          ) : null}
        </>
      ) : null}

      {tab === 'societies' ? (
        <>
          {socForm ? (
            <Card style={{ gap: 12 }}>
              <Text variant="bodyStrong">{soc.id ? 'Edit society' : 'Add a society'}</Text>
              <Row style={{ flexWrap: 'wrap', gap: 12 }}>
                <Input label="Name" value={soc.name} onChangeText={(name) => setSoc({ ...soc, name })} />
                <Input label="Locality" value={soc.locality} onChangeText={(locality) => setSoc({ ...soc, locality })} />
                <Input label="City" value={soc.city} onChangeText={(city) => setSoc({ ...soc, city })} />
                <Input label="PIN code" keyboardType="number-pad" value={soc.pinCode} onChangeText={(pinCode) => setSoc({ ...soc, pinCode: pinCode.replace(/\D/g, '').slice(0, 6) })} />
              </Row>
              <Text variant="meta" tone={color.ink2}>Default manager for new homes here</Text>
              <Chips label="Manager" options={managerOpts} value={soc.managerId} onChange={(managerId) => setSoc({ ...soc, managerId })} />
              <Row style={{ gap: 8 }}>
                <Button label="Save society" size="m" disabled={!soc.name.trim() || !soc.city.trim()} loading={act.busy === 'soc'}
                  onPress={() => doAct('soc', async () => { await adminApi.saveSociety(soc); setSocForm(false); setSoc(EMPTY_SOC); }, `${soc.name} saved.`)} />
                <Button label="Cancel" kind="secondary" size="m" onPress={() => { setSocForm(false); setSoc(EMPTY_SOC); }} />
              </Row>
            </Card>
          ) : <Button label="+ Add society" size="m" style={{ alignSelf: 'flex-start' }} onPress={() => { setSoc(EMPTY_SOC); setSocForm(true); }} />}
          <Loading loading={socs.loading && !socs.data} error={socs.error} onRetry={socs.reload} />
          {socs.data ? (
            <ListCard title="Societies" count={socs.data.length}>
              {socs.data.map((s) => (
                <ListRow key={s.id} onPress={() => editSoc(s)}>
                  <View style={{ flex: 1, minWidth: 180 }}>
                    <Text variant="smallStrong" style={{ fontSize: 14 }}>{s.name}</Text>
                    <Text variant="meta" tone={color.muted}>{[s.locality, s.city, s.pinCode].filter(Boolean).join(', ')}</Text>
                  </View>
                  <Text variant="meta" tone={s.managerId ? color.ink2 : color.saffron700} style={{ width: 140 }}>{s.managerId ? s.managerName : 'No manager yet'}</Text>
                  <Text variant="meta" tone={color.ink2} style={{ width: 70 }}>{s.homes} homes</Text>
                  <Text variant="meta" tone={color.teal700}>Edit</Text>
                </ListRow>
              ))}
            </ListCard>
          ) : null}
        </>
      ) : null}

      {tab === 'claims' ? (
        <>
          <Text variant="small" tone={color.ink2}>Someone asked to join a home that already exists. Check with the owner or RWA before verifying: once verified they see the whole house record.</Text>
          <Loading loading={claims.loading && !claims.data} error={claims.error} onRetry={claims.reload} />
          {claims.data ? (
            <ListCard title="Waiting for verification" count={claims.data.length} empty="No claims waiting.">
              {claims.data.map((c) => (
                <ListRow key={c.residencyId} selected={open === c.residencyId} onPress={() => { setOpen(open === c.residencyId ? null : c.residencyId); setRejectReason(''); }}
                  expanded={
                    <Row style={{ flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
                      <Button label="Verify" size="m" loading={act.busy === `ver-${c.residencyId}`} onPress={() => doAct(`ver-${c.residencyId}`, () => adminApi.verifyClaim(c.residencyId), `${c.person} now has access to ${c.homeUnit}.`)} />
                      <Input label="Reason to reject" value={rejectReason} onChangeText={setRejectReason} />
                      <Button label="Reject" kind="dark" size="m" disabled={rejectReason.trim().length < 3} loading={act.busy === `rej-${c.residencyId}`}
                        onPress={() => doAct(`rej-${c.residencyId}`, () => adminApi.rejectClaim(c.residencyId, rejectReason.trim()), 'Claim rejected.')} />
                    </Row>
                  }>
                  <View style={{ flex: 1, minWidth: 180 }}>
                    <Text variant="smallStrong" style={{ fontSize: 14 }}>{c.person} → {c.homeUnit}</Text>
                    <Text variant="meta" tone={color.muted}>+{c.phone} · {c.kind} · {c.society}</Text>
                  </View>
                  <Text variant="meta" tone={color.ink2}>Asked {c.createdAt}</Text>
                </ListRow>
              ))}
            </ListCard>
          ) : null}
        </>
      ) : null}
    </AdminShell>
  );
}
