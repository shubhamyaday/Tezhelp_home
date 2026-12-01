import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { Screen, Text, Card, SectionLabel, Row, Button, StatusPill, inr } from '@/components/ui';
import { useStore } from '@/data/store';
import { color } from '@/theme/tokens';

export default function RequestDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { requestById, rate, approve, vendors } = useStore();
  const r = requestById(id);

  if (!r) {
    return (
      <Screen>
        <Text variant="h1">Request not found</Text>
        <Button label="Back to requests" onPress={() => router.replace('/family/requests')} />
      </Screen>
    );
  }

  const vendor = vendors.find((v) => v.id === r.vendorId);
  const total = r.bill?.reduce((a, b) => a + b.amount, 0);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: color.canvas }}>
      <Row style={{ backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: color.line, paddingHorizontal: 8, paddingVertical: 10 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/family/requests'))} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Feather name="chevron-left" size={24} color={color.ink} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">{r.title}</Text>
          <Text variant="meta" tone={color.muted}>Request #{r.id} · {r.createdAt}</Text>
        </View>
        <StatusPill status={r.status} />
      </Row>

      <Screen edges={[]} contentStyle={{ paddingTop: 14, gap: 14 }}>
        {r.status === 'awaiting_approval' ? (
          <Card tone="warn" style={{ gap: 8 }}>
            <Text variant="bodyStrong">Approve this fix?</Text>
            <Text variant="small" tone={color.ink2}>{r.detail} · {r.slot}</Text>
            <Button label={`Approve · est. ${inr(r.estimate ?? 0)}`} size="m" onPress={() => approve(r.id)} />
          </Card>
        ) : null}

        {r.status === 'vendor_booked' || r.status === 'in_progress' ? (
          <Card tone="teal" style={{ gap: 2 }}>
            <Text variant="bodyStrong" tone={color.teal900}>{r.status === 'in_progress' ? 'Work in progress' : 'Booked'}{r.slot ? ` · ${r.slot}` : ''}</Text>
            <Text variant="small" tone="#24433C">{vendor ? `${vendor.person} from ${vendor.name}` : 'Your manager will confirm the vendor shortly'}. You'll get photos and the bill when it's done.</Text>
          </Card>
        ) : null}

        <Card>
          <SectionLabel>Timeline</SectionLabel>
          {r.timeline.map((e, i) => (
            <Row key={i} style={{ paddingVertical: 4, alignItems: 'flex-start', gap: 10 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color.teal700, marginTop: 4 }} />
              <Text variant="small" style={{ flex: 1, fontSize: 13 }}>{e.label}</Text>
              <Text variant="meta" tone={color.muted}>{e.at}</Text>
            </Row>
          ))}
        </Card>

        {r.status === 'completed' ? (
          <>
            <Card>
              <SectionLabel>Proof of work</SectionLabel>
              <Row style={{ gap: 8 }}>
                {['Before', 'After'].map((p) => (
                  <View key={p} style={{ flex: 1, height: 84, borderRadius: 10, backgroundColor: color.photo, justifyContent: 'flex-end', padding: 8 }}>
                    <Text variant="meta" tone={color.ink2}>{p} photo</Text>
                  </View>
                ))}
              </Row>
              {vendor ? <Text variant="small" tone={color.ink2} style={{ marginTop: 8 }}>{vendor.person} · {vendor.name}</Text> : null}
            </Card>

            {r.bill ? (
              <Card>
                <SectionLabel>Bill</SectionLabel>
                {r.bill.map((b) => (
                  <Row key={b.label} style={{ justifyContent: 'space-between', paddingVertical: 3 }}>
                    <Text variant="small">{b.label}</Text>
                    <Text variant="small">{inr(b.amount)}</Text>
                  </Row>
                ))}
                <Row style={{ justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: color.lineSoft, paddingTop: 8, marginTop: 4 }}>
                  <Text variant="smallStrong" style={{ fontSize: 14 }}>Paid from wallet</Text>
                  <Text variant="smallStrong" style={{ fontSize: 14 }}>{inr(total ?? 0)}</Text>
                </Row>
              </Card>
            ) : null}

            <Card tone="teal">
              <Text variant="smallStrong" tone={color.teal900}>Home profile updated</Text>
              <Text variant="meta" tone="#24433C">Last serviced 1 Dec 2026 · Next reminder March 2027</Text>
            </Card>

            <Card>
              <Text variant="bodyStrong" style={{ fontSize: 14, marginBottom: 6 }}>How did {vendor?.person ?? 'the vendor'} do?</Text>
              <Row style={{ gap: 4 }}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Pressable key={n} accessibilityRole="button" accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`} onPress={() => rate(r.id, n)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontSize: 28, lineHeight: 32 }} tone={n <= (r.rating ?? 0) ? color.saffron600 : '#D5D2C8'}>★</Text>
                  </Pressable>
                ))}
              </Row>
            </Card>
          </>
        ) : null}
      </Screen>
    </SafeAreaView>
  );
}
