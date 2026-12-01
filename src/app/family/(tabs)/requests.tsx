import { useState } from 'react';
import { Link, router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Screen, Text, Card, Row, Button, StatusPill } from '@/components/ui';
import { useStore } from '@/data/store';
import { color } from '@/theme/tokens';

export default function Requests() {
  const { requests, homeId } = useStore();
  const [tab, setTab] = useState<'active' | 'done'>('active');
  const mine = requests.filter((r) => r.homeId === homeId);
  const active = mine.filter((r) => r.status !== 'completed');
  const list = tab === 'active' ? active : mine.filter((r) => r.status === 'completed');

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text variant="h1">Requests</Text>
        <Button label="+ New" size="m" onPress={() => router.push('/family/chat')} />
      </Row>

      <View accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: color.stone, borderRadius: 12, padding: 4 }}>
        {(['active', 'done'] as const).map((t) => {
          const on = tab === t;
          return (
            <Pressable
              key={t}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => setTab(t)}
              style={{ flex: 1, height: 40, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? '#fff' : 'transparent' }}
            >
              <Text variant="smallStrong" tone={on ? color.ink : color.muted} style={{ fontSize: 14 }}>
                {t === 'active' ? `Active (${active.length})` : 'Completed'}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {list.length === 0 ? (
        <Card><Text tone={color.muted}>Nothing here yet. Message your home manager in Chat to start a request.</Text></Card>
      ) : (
        list.map((r) => (
          <Link key={r.id} href={{ pathname: '/family/request/[id]', params: { id: r.id } }} asChild>
            <Pressable accessibilityRole="link">
              <Card style={{ gap: 4 }}>
                <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <Text variant="bodyStrong" style={{ flex: 1 }}>{r.title}</Text>
                  <StatusPill status={r.status} />
                </Row>
                <Text variant="small" tone={color.ink2}>{r.detail}</Text>
                <Text variant="meta" tone={color.muted} style={{ marginTop: 4 }}>
                  {r.status === 'awaiting_approval' ? 'Approve to book' : `Raised ${r.createdAt}`} · #{r.id}
                </Text>
              </Card>
            </Pressable>
          </Link>
        ))
      )}
    </Screen>
  );
}
