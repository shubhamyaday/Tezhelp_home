import { Link, router, useLocalSearchParams } from 'expo-router';
import { Pressable, View } from 'react-native';
import { ManagerShell } from '@/components/ManagerShell';
import { Text, Card, SectionLabel, Row, Divider, StatusPill, Button, inr } from '@/components/ui';
import { useStore } from '@/data/store';
import { color, font } from '@/theme/tokens';
import { HomeChatPanel } from '@/components/HomeChatPanel';

export default function ManagerHome() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { requests, homes, plans, appliances, staff: allStaff, completeness } = useStore();
  const home = homes.find((h) => h.id === id);
  if (!home) {
    return (
      <ManagerShell active="homes">
        <Text variant="h1">Home not found</Text>
      </ManagerShell>
    );
  }
  const plan = plans.find((p) => p.id === home.plan);
  const apps = appliances.filter((a) => a.homeId === home.id);
  const staff = allStaff.filter((s) => s.homeId === home.id);
  const score = completeness[home.id] ?? 0;
  const history = requests.filter((r) => r.homeId === home.id);

  return (
    <ManagerShell active="homes">
      <View>
        <Link href="/manager" asChild>
          <Pressable accessibilityRole="link" style={{ minHeight: 32, justifyContent: 'center' }}>
            <Text variant="small" tone={color.teal700}>← Back to queue</Text>
          </Pressable>
        </Link>
        <Text style={{ fontFamily: font.display, fontSize: 28 }}>{home.unit} · {home.owners}</Text>
        <Text variant="small" tone={color.muted}>{plan?.name} plan · member since {home.memberSince} · {home.society}</Text>
      </View>

      <Card tone={score < 80 ? 'warn' : 'teal'} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <View style={{ flex: 1, minWidth: 200 }}>
          <Text variant="bodyStrong">Home profile {score}% complete</Text>
          <Text variant="small" tone={color.ink2}>{score < 80 ? 'Walk the rooms and snap appliance labels to fill the gaps.' : 'Well documented. Keep it current after every job.'}</Text>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: color.stone, marginTop: 8 }}>
            <View style={{ width: `${score}%`, height: 6, borderRadius: 3, backgroundColor: color.teal700 }} />
          </View>
        </View>
        <Button label="Start / continue audit" size="m" onPress={() => router.push({ pathname: '/manager/audit/[id]', params: { id: home.id } })} />
      </Card>

      <HomeChatPanel homeId={home.id} familyName={home.owners} />

      <Card style={{ paddingHorizontal: 0 }}>
        <View style={{ paddingHorizontal: 14 }}><SectionLabel>Appliances ({apps.length} shown)</SectionLabel></View>
        {apps.length === 0 ? <Text variant="small" tone={color.muted} style={{ paddingHorizontal: 14 }}>Not logged yet. Book the home audit.</Text> : null}
        {apps.map((a, i) => (
          <View key={a.id}>
            {i > 0 && <Divider />}
            <Row style={{ flexWrap: 'wrap', padding: 14, gap: 12 }}>
              <View style={{ flex: 1, minWidth: 180 }}>
                <Text variant="smallStrong" style={{ fontSize: 14 }}>{a.name}</Text>
                <Text variant="meta" tone={color.muted}>{a.room} · {a.ageYears} yrs · warranty {a.warranty.toLowerCase()}</Text>
              </View>
              <Text variant="meta" tone={color.ink2}>Last: {a.lastService ?? '—'}</Text>
              <Text variant="smallStrong" tone={a.overdue ? color.saffron700 : color.ink} style={{ minWidth: 100, textAlign: 'right' }}>{a.nextDue}</Text>
            </Row>
          </View>
        ))}
      </Card>

      <Row style={{ flexWrap: 'wrap', alignItems: 'stretch', gap: 18 }}>
        <Card style={{ flex: 1, minWidth: 260 }}>
          <SectionLabel>Home staff</SectionLabel>
          {staff.length === 0 ? <Text variant="small" tone={color.muted}>None recorded</Text> : null}
          {staff.map((s) => (
            <View key={s.id} style={{ paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: color.lineSoft }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Text variant="smallStrong">{s.name} · {s.role.toLowerCase()}</Text>
                <Text variant="small" tone={color.muted}>{s.hours} · {inr(s.salary)}</Text>
              </Row>
              {s.note ? <Text variant="meta" tone={color.saffron700}>{s.note}</Text> : null}
            </View>
          ))}
        </Card>
        <Card style={{ flex: 1, minWidth: 260 }}>
          <SectionLabel>Notes & preferences</SectionLabel>
          <Text variant="small" tone={color.ink2}>{home.notes || 'No notes yet.'}</Text>
        </Card>
        <Card style={{ flex: 1, minWidth: 260 }}>
          <SectionLabel>Request history</SectionLabel>
          {history.map((r) => (
            <Row key={r.id} style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
              <Text variant="small" style={{ flex: 1 }}>{r.title}</Text>
              <StatusPill status={r.status} managerView />
            </Row>
          ))}
        </Card>
      </Row>
    </ManagerShell>
  );
}
