import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { AdminShell, Input, ListCard, ListRow, Loading, Search, Status, Toggle } from '@/components/admin';
import { Button, Card, Pill, Row, Text, inr } from '@/components/ui';
import { adminApi, useAction, useLoad } from '@/data/admin';
import type { AdminPlan } from '@/data/adminTypes';
import { color, font } from '@/theme/tokens';

type Draft = { name: string; tagline: string; price: string; benefits: string; auto: string; highlight: boolean; active: boolean };
const toDraft = (p: AdminPlan): Draft => ({
  name: p.name, tagline: p.tagline, price: String(p.price), benefits: p.benefits.join('\n'),
  auto: String(p.autoApproveUpto), highlight: p.highlight, active: p.active,
});

/** Membership plans (price, benefits, AI booking limit) and which societies we serve. */
export default function Plans() {
  const plans = useLoad(() => adminApi.plans());
  const [q, setQ] = useState('');
  const areas = useLoad(() => adminApi.serviceAreas(q), [q]);
  const act = useAction();
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});

  useEffect(() => { if (plans.data) setDrafts(Object.fromEntries(plans.data.map((p) => [p.id, toDraft(p)]))); }, [plans.data]);
  const set = (id: string, patch: Partial<Draft>) => setDrafts((d) => ({ ...d, [id]: { ...d[id], ...patch } }));

  const save = async (p: AdminPlan) => {
    const d = drafts[p.id];
    const ok = await act.run(`plan-${p.id}`, () => adminApi.savePlan({
      id: p.id, name: d.name.trim(), tagline: d.tagline.trim(), price: Number(d.price) || 0,
      benefits: d.benefits.split('\n').map((b) => b.trim()).filter(Boolean),
      autoApproveUpto: Number(d.auto) || 0, highlight: d.highlight, active: d.active,
    }), `${d.name} saved. New members pay ${inr(Number(d.price) || 0)}/month; current members keep their price until they change plan.`);
    if (ok) plans.reload();
  };

  return (
    <AdminShell active="plans" title="Plans & launch area" subtitle="Set membership prices and benefits, and choose which societies can sign up.">
      <Status error={act.error} notice={act.notice} />
      <Loading loading={plans.loading && !plans.data} error={plans.error} onRetry={plans.reload} />

      <Row style={{ flexWrap: 'wrap', gap: 14, alignItems: 'stretch' }}>
        {(plans.data ?? []).map((p) => {
          const d = drafts[p.id];
          if (!d) return null;
          const changed = JSON.stringify(d) !== JSON.stringify(toDraft(p));
          return (
            <Card key={p.id} style={{ flexBasis: 320, flexGrow: 1, gap: 10, justifyContent: 'flex-start', borderWidth: d.highlight ? 2 : 1, borderColor: d.highlight ? color.teal700 : color.line }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Text style={{ fontFamily: font.display, fontSize: 20 }}>{d.name || p.id}</Text>
                <Pill label={`${p.members} member${p.members === 1 ? '' : 's'}`} bg={color.stone} fg={color.ink2} />
              </Row>
              <Input label="Plan name" style={{ flexGrow: 0, flexBasis: 'auto' }} value={d.name} onChangeText={(v) => set(p.id, { name: v })} />
              <Input label="One-line promise" style={{ flexGrow: 0, flexBasis: 'auto' }} value={d.tagline} onChangeText={(v) => set(p.id, { tagline: v })} />
              <Row style={{ gap: 10, flexWrap: 'wrap' }}>
                <Input label="Price per month (₹)" keyboardType="number-pad" value={d.price} onChangeText={(v) => set(p.id, { price: v.replace(/\D/g, '') })} />
                <Input label="AI may book up to (₹)" keyboardType="number-pad" value={d.auto} onChangeText={(v) => set(p.id, { auto: v.replace(/\D/g, '') })} />
              </Row>
              <Input label="Benefits (one per line)" multiline value={d.benefits} onChangeText={(v) => set(p.id, { benefits: v })}
                style={{ flexGrow: 0, flexBasis: 'auto' }} />
              <Row style={{ gap: 16, flexWrap: 'wrap' }}>
                <Row style={{ gap: 8 }}><Toggle label="Most popular" value={d.highlight} onChange={(v) => set(p.id, { highlight: v })} /><Text variant="small">Most popular</Text></Row>
                <Row style={{ gap: 8 }}><Toggle label="On sale" value={d.active} onChange={(v) => set(p.id, { active: v })} /><Text variant="small">On sale</Text></Row>
              </Row>
              <Button label="Save plan" size="m" disabled={!changed || !d.name.trim()} loading={act.busy === `plan-${p.id}`} onPress={() => save(p)} />
            </Card>
          );
        })}
      </Row>

      <View style={{ gap: 10 }}>
        <Text variant="bodyStrong">Launch area</Text>
        <Text variant="small" tone={color.ink2}>Only societies switched on here can create a home. Everyone else sees "Coming soon" and can join the waitlist. Search to open a new society.</Text>
        <Search value={q} onChange={setQ} placeholder="Search any Gurugram society or sector" />
        <Loading loading={areas.loading && !areas.data} error={areas.error} onRetry={areas.reload} />
        {areas.data ? (
          <ListCard title={q ? 'Search results' : 'Open societies'} count={areas.data.length} empty="No society matches.">
            {areas.data.map((s) => (
              <ListRow key={s.id}>
                <View style={{ flex: 2, minWidth: 180 }}>
                  <Text variant="smallStrong" style={{ fontSize: 14 }}>{s.name}</Text>
                  <Text variant="meta" tone={color.muted}>{s.locality}</Text>
                </View>
                <Text variant="meta" tone={color.ink2} style={{ minWidth: 70 }}>{s.homes} homes</Text>
                <Text variant="meta" tone={s.waitlist ? color.saffron700 : color.muted} style={{ minWidth: 80 }}>{s.waitlist} waiting</Text>
                <Toggle label={`Serve ${s.name}`} value={s.inService} disabled={act.busy === `area-${s.id}`}
                  onChange={async (on) => { if (await act.run(`area-${s.id}`, () => adminApi.setServiceArea(s.id, on), on ? `${s.name} is open for sign-ups.` : `${s.name} closed to new sign-ups.`)) areas.reload(); }} />
              </ListRow>
            ))}
          </ListCard>
        ) : null}
      </View>
    </AdminShell>
  );
}
