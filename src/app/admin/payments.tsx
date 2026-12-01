import { useState } from 'react';
import { View } from 'react-native';
import { AdminShell, Chips, Kpi, ListCard, ListRow, Loading, Status, inrShort } from '@/components/admin';
import { Button, Pill, Row, Text, inr } from '@/components/ui';
import { adminApi, useAction, useLoad } from '@/data/admin';
import { color } from '@/theme/tokens';

type Tab = 'payouts' | 'subscriptions' | 'ledger';
const PAYOUT: Record<string, [string, string]> = {
  pending: [color.saffron50, color.saffron800], processing: [color.blue50, color.blue800], paid: [color.teal50, color.teal900], failed: ['#F8D9D4', '#8A1F11'],
};


export default function Payments() {
  const [tab, setTab] = useState<Tab>('payouts');
  const payouts = useLoad(() => adminApi.payouts());
  const subs = useLoad(() => adminApi.subscriptions());
  const ledger = useLoad(() => adminApi.ledger());
  const plans = useLoad(() => adminApi.plans());
  const PRICE: Record<string, number> = Object.fromEntries((plans.data ?? []).map((p) => [p.id, p.price]));
  const act = useAction();
  const doAct = async (key: string, fn: () => Promise<unknown>, done: string) => { if (await act.run(key, fn, done)) payouts.reload(); };

  const owed = (payouts.data ?? []).filter((p) => p.status === 'pending' || p.status === 'failed');
  const active = (subs.data ?? []).filter((s) => s.status === 'active');

  return (
    <AdminShell active="payments" title="Payments" subtitle="Vendor payouts, plan subscriptions and the wallet ledger. Wallet adjustments are made per home under Homes.">
      <Row style={{ flexWrap: 'wrap', gap: 12, alignItems: 'stretch' }}>
        <Kpi label="Monthly recurring revenue" value={inrShort(active.reduce((a, s) => a + (PRICE[s.plan] ?? 0), 0))} tone={color.teal700} hint={`${active.length} active plans`} />
        <Kpi label="Owed to vendors" value={inrShort(owed.reduce((a, p) => a + p.amount, 0))} hint={`${owed.length} payouts pending or failed`} tone={owed.some((p) => p.status === 'failed') ? color.saffron700 : color.ink} />
        <Kpi label="Plans at risk" value={String((subs.data ?? []).filter((s) => s.status === 'halted').length)} hint="payment failed, renewal halted" />
      </Row>
      <Chips label="Section" value={tab} onChange={setTab} options={[
        { value: 'payouts', label: 'Vendor payouts' }, { value: 'subscriptions', label: 'Subscriptions' }, { value: 'ledger', label: 'Wallet ledger' },
      ]} />
      <Status error={act.error} notice={act.notice} />

      {tab === 'payouts' ? (
        <>
          <Loading loading={payouts.loading && !payouts.data} error={payouts.error} onRetry={payouts.reload} />
          {payouts.data ? (
            <ListCard title="Payouts, newest first" count={payouts.data.length} empty="No payouts yet.">
              {payouts.data.map((p) => (
                <ListRow key={p.id}>
                  <View style={{ flex: 1, minWidth: 160 }}>
                    <Text variant="smallStrong" style={{ fontSize: 14 }}>{p.vendorName}</Text>
                    <Text variant="meta" tone={color.muted}>Job {p.requestId} · {p.createdAt}</Text>
                  </View>
                  <Text variant="smallStrong" style={{ width: 80, textAlign: 'right' }}>{inr(p.amount)}</Text>
                  <Pill label={p.status} bg={PAYOUT[p.status][0]} fg={PAYOUT[p.status][1]} />
                  {p.status === 'failed' ? <Button label="Retry" kind="secondary" size="m" loading={act.busy === `retry-${p.id}`} onPress={() => doAct(`retry-${p.id}`, () => adminApi.setPayoutStatus(p.id, 'pending'), 'Queued for the next payout run.')} /> : null}
                  {p.status !== 'paid' ? <Button label="Mark paid" kind="tonal" size="m" loading={act.busy === `paid-${p.id}`} onPress={() => doAct(`paid-${p.id}`, () => adminApi.setPayoutStatus(p.id, 'paid'), 'Marked as paid (paid outside RazorpayX).')} /> : null}
                </ListRow>
              ))}
            </ListCard>
          ) : null}
        </>
      ) : null}

      {tab === 'subscriptions' ? (
        <>
          <Loading loading={subs.loading && !subs.data} error={subs.error} onRetry={subs.reload} />
          {subs.data ? (
            <ListCard title="Subscriptions" count={subs.data.length} empty="No subscriptions yet.">
              {subs.data.map((s) => (
                <ListRow key={s.id}>
                  <Text variant="smallStrong" style={{ flex: 1, minWidth: 100, fontSize: 14 }}>{s.unit}</Text>
                  <Text variant="small" style={{ width: 120 }}>{s.plan.replace('_', ' ')} · {inr(PRICE[s.plan] ?? 0)}</Text>
                  <Text variant="meta" tone={color.muted} style={{ width: 130 }}>{s.periodEnd ? `renews ${s.periodEnd}` : '—'}</Text>
                  <Pill label={s.status} bg={s.status === 'active' ? color.teal50 : s.status === 'halted' ? color.saffron50 : color.stone} fg={s.status === 'active' ? color.teal900 : s.status === 'halted' ? color.saffron800 : color.ink2} />
                </ListRow>
              ))}
            </ListCard>
          ) : null}
        </>
      ) : null}

      {tab === 'ledger' ? (
        <>
          <Loading loading={ledger.loading && !ledger.data} error={ledger.error} onRetry={ledger.reload} />
          {ledger.data ? (
            <ListCard title="Wallet ledger, newest first" count={ledger.data.length} empty="No wallet activity yet.">
              {ledger.data.map((l) => (
                <ListRow key={l.id}>
                  <Text variant="meta" tone={color.muted} style={{ width: 120 }}>{l.at}</Text>
                  <Text variant="smallStrong" style={{ width: 80 }}>{l.unit}</Text>
                  <Text variant="small" style={{ flex: 1, minWidth: 160 }}>{l.reason}</Text>
                  <Text variant="smallStrong" tone={l.amount < 0 ? color.ink : color.teal700} style={{ width: 90, textAlign: 'right' }}>{l.amount > 0 ? '+' : ''}{inr(l.amount)}</Text>
                </ListRow>
              ))}
            </ListCard>
          ) : null}
        </>
      ) : null}
    </AdminShell>
  );
}
