import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Screen, Text, Card, SectionLabel, Row, Divider } from '@/components/ui';
import { useStore } from '@/data/store';
import { color, font } from '@/theme/tokens';

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

export default function FamilyHome() {
  const { requests, homes, homeId, staff: allStaff, upcoming, appliances, completeness } = useStore();
  const home = homes.find((h) => h.id === homeId);
  if (!home) return null;
  const staff = allStaff.filter((s) => s.homeId === home.id);
  const myAppliances = appliances.filter((a) => a.homeId === home.id);
  const score = completeness[home.id] ?? 0;
  const mine = requests.filter((r) => r.homeId === home.id);
  const done = mine.filter((r) => r.status === 'completed').length;
  const tiles = [
    { n: String(myAppliances.length), t: 'Appliances', d: `${myAppliances.filter((a) => a.warranty.startsWith('Till') || a.warranty.startsWith('AMC')).length} under warranty or AMC` },
    { n: String(staff.length), t: 'Home staff', d: staff.map((s) => `${s.name} (${s.role.toLowerCase()})`).join(', ') || 'Add your cook, maid or driver' },
    { n: String(upcoming.filter((u) => u.action === 'Pay').length), t: 'Bills & dues', d: 'Tracked for you' },
    { n: `${score}%`, t: 'Profile complete', d: score < 80 ? 'Your manager will fill the gaps' : 'Your home is well known' },
  ];

  return (
    <Screen>
      <View>
        <Text variant="small" tone={color.muted}>{home.unit} · {home.society}</Text>
        <Text variant="h1">{greeting()}</Text>
      </View>

      <Card tone="dark" style={{ flexDirection: 'row', borderRadius: 16 }}>
        {[
          { v: String(mine.length), l: 'requests', c: '#fff' },
          { v: String(done), l: 'done', c: '#fff' },
          { v: `~${Math.round(done * 1.5)} h`, l: 'saved for you', c: color.mint },
        ].map((k) => (
          <View key={k.l} style={{ flex: 1 }}>
            <Text style={{ fontFamily: font.display, fontSize: 22 }} tone={k.c}>{k.v}</Text>
            <Text variant="meta" tone={color.onDarkMuted}>{k.l}</Text>
          </View>
        ))}
      </Card>

      <View>
        <SectionLabel>Coming up</SectionLabel>
        <Card style={{ padding: 0 }}>
          {upcoming.length === 0 ? <Text variant="small" tone={color.muted} style={{ padding: 14 }}>Nothing due. Your maintenance plan appears after the home audit.</Text> : null}
          {upcoming.map((u, i) => (
            <View key={u.id}>
              {i > 0 && <Divider />}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${u.action} ${u.title}`}
                onPress={() => router.push('/family/chat')}
                style={{ minHeight: 56, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12 }}
              >
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: u.urgent ? color.saffron600 : color.teal700 }} />
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong" style={{ fontSize: 14 }}>{u.title}</Text>
                  <Text variant="meta" tone={u.urgent ? color.saffron700 : color.muted}>{u.detail}</Text>
                </View>
                <Text variant="meta" tone={color.teal700} style={{ fontFamily: font.bodySemi }}>{u.action}</Text>
              </Pressable>
            </View>
          ))}
        </Card>
      </View>

      <View>
        <SectionLabel>Your home profile</SectionLabel>
        <Row style={{ flexWrap: 'wrap', gap: 10 }}>
          {tiles.map((t) => (
            <Card key={t.t} style={{ flexBasis: '47%', flexGrow: 1 }}>
              <Text style={{ fontFamily: font.display, fontSize: 20 }}>{t.n}</Text>
              <Text variant="smallStrong">{t.t}</Text>
              <Text variant="meta" tone={color.muted}>{t.d}</Text>
            </Card>
          ))}
        </Row>
      </View>
    </Screen>
  );
}
