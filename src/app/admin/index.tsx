import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { AdminShell, Kpi, ListCard, ListRow, Loading, inrShort } from '@/components/admin';
import { Button, Card, Row, Text } from '@/components/ui';
import { adminApi, useLoad } from '@/data/admin';
import type { Overview } from '@/data/adminTypes';
import { color } from '@/theme/tokens';

const STATUS: { key: string; label: string; tone: string }[] = [
  { key: 'new', label: 'New', tone: color.saffron600 },
  { key: 'awaiting_approval', label: 'Awaiting family', tone: '#C9A227' },
  { key: 'vendor_booked', label: 'Vendor booked', tone: color.teal700 },
  { key: 'in_progress', label: 'In progress', tone: color.blue800 },
  { key: 'completed', label: 'Completed', tone: color.ink },
  { key: 'cancelled', label: 'Cancelled', tone: '#9A9EA5' },
];

const ALERT_ROUTE: Record<Overview['alerts'][number]['kind'], string> = {
  sla: '/admin/requests', payout: '/admin/payments', vendor: '/admin/vendors', claim: '/admin/homes', wallet: '/admin/homes',
};
const ALERT_ICON: Record<Overview['alerts'][number]['kind'], React.ComponentProps<typeof Feather>['name']> = {
  sla: 'clock', payout: 'alert-triangle', vendor: 'star', claim: 'user-check', wallet: 'credit-card',
};

export default function AdminOverview() {
  const { data: o, loading, error, reload } = useLoad(() => adminApi.overview());

  return (
    <AdminShell active="overview" title="Overview" subtitle="Everything across TezHelp right now"
      actions={<Button label="Refresh" kind="secondary" size="m" onPress={reload} loading={loading && !!o} />}>
      <Loading loading={loading && !o} error={error} onRetry={reload} />
      {o ? (
        <>
          <Row style={{ flexWrap: 'wrap', gap: 12, alignItems: 'stretch' }}>
            <Kpi label="Monthly recurring revenue" value={inrShort(o.mrr)} tone={color.teal700} hint={`${o.subscriptions_active} active plans`} />
            <Kpi label="Job value, last 30 days" value={inrShort(o.gmv_30d)} hint={`${o.completed_30d} jobs completed`} />
            <Kpi label="Open requests" value={String(o.open_requests)} hint={`${o.sla_breached} past SLA`} tone={o.sla_breached ? color.saffron700 : color.ink} />
            <Kpi label="Avg rating, 30 days" value={o.avg_rating_30d ? `${o.avg_rating_30d} ★` : '—'} />
          </Row>
          <Row style={{ flexWrap: 'wrap', gap: 12, alignItems: 'stretch' }}>
            <Kpi label="Homes" value={String(o.homes)} hint={`${o.societies} societies`} />
            <Kpi label="Families" value={String(o.families)} hint={`${o.pending_claims} claims waiting`} />
            <Kpi label="Profile completeness" value={`${o.avg_completeness}%`} hint="average across homes" tone={o.avg_completeness < 70 ? color.saffron700 : color.ink} />
            <Kpi label="Team" value={`${o.managers} · ${o.vendors_active}`} hint="managers · active vendors" />
            <Kpi label="Payouts to send" value={inrShort(o.payouts_pending_amount)} hint={`${o.payouts_pending} pending or failed`} />
          </Row>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 18, alignItems: 'flex-start' }}>
            <Card style={{ flexBasis: 380, flexGrow: 1, gap: 10 }}>
              <Text variant="label" tone={color.muted}>Requests by status</Text>
              {(() => {
                const max = Math.max(1, ...STATUS.map((s) => o.by_status[s.key as keyof typeof o.by_status] ?? 0));
                return STATUS.map((s) => {
                  const n = o.by_status[s.key as keyof typeof o.by_status] ?? 0;
                  return (
                    <Pressable key={s.key} accessibilityRole="link" accessibilityLabel={`${s.label}: ${n}`} onPress={() => router.push({ pathname: '/admin/requests', params: { status: s.key } })}>
                      <Row style={{ gap: 10 }}>
                        <Text variant="small" style={{ width: 120 }}>{s.label}</Text>
                        <View style={{ flex: 1, height: 14, backgroundColor: color.stone, borderRadius: 7 }}>
                          <View style={{ width: `${(n / max) * 100}%`, height: 14, borderRadius: 7, backgroundColor: s.tone }} />
                        </View>
                        <Text variant="smallStrong" style={{ width: 32, textAlign: 'right' }}>{n}</Text>
                      </Row>
                    </Pressable>
                  );
                });
              })()}
            </Card>

            <View style={{ flexBasis: 380, flexGrow: 1 }}>
              <ListCard title="Needs attention" count={o.alerts.length} empty="All clear. Nothing needs attention.">
                {o.alerts.map((a, i) => (
                  <ListRow key={`${a.kind}-${a.ref}-${i}`} onPress={() => router.push(ALERT_ROUTE[a.kind])}>
                    <Feather name={ALERT_ICON[a.kind]} size={16} color={a.kind === 'sla' || a.kind === 'payout' ? color.saffron700 : color.ink2} />
                    <Text variant="small" style={{ flex: 1, minWidth: 200 }}>{a.text}</Text>
                    <Feather name="chevron-right" size={16} color={color.muted} />
                  </ListRow>
                ))}
              </ListCard>
            </View>
          </View>
          {o.suspended_users ? <Text variant="meta" tone={color.muted}>{o.suspended_users} suspended account{o.suspended_users === 1 ? '' : 's'}.</Text> : null}
        </>
      ) : null}
    </AdminShell>
  );
}
