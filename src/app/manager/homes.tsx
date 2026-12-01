import { Link } from 'expo-router';
import { Pressable, View } from 'react-native';
import { ManagerShell } from '@/components/ManagerShell';
import { Text, Card, Row, Divider, SectionLabel } from '@/components/ui';
import { useStore } from '@/data/store';
import { color, font } from '@/theme/tokens';

/** All homes this manager looks after, least-complete profiles first. */
export default function Homes() {
  const { homes, completeness, requests } = useStore();
  const list = [...homes].sort((a, b) => (completeness[a.id] ?? 0) - (completeness[b.id] ?? 0));
  return (
    <ManagerShell active="homes">
      <Text style={{ fontFamily: font.display, fontSize: 28 }}>Homes</Text>
      <Card style={{ paddingHorizontal: 0, paddingBottom: 0 }}>
        <View style={{ paddingHorizontal: 14 }}><SectionLabel>Least complete profiles first</SectionLabel></View>
        {list.map((h, i) => {
          const score = completeness[h.id] ?? 0;
          const open = requests.filter((r) => r.homeId === h.id && r.status !== 'completed').length;
          return (
            <View key={h.id}>
              {i > 0 && <Divider />}
              <Link href={{ pathname: '/manager/home/[id]', params: { id: h.id } }} asChild>
                <Pressable accessibilityRole="link" style={{ padding: 14 }}>
                  <Row style={{ flexWrap: 'wrap' }}>
                    <Text variant="smallStrong" style={{ width: 72 }}>{h.unit}</Text>
                    <Text variant="small" style={{ flex: 1, minWidth: 140 }}>{h.owners}</Text>
                    <Text variant="meta" tone={color.ink2} style={{ width: 110 }}>{open} open request{open === 1 ? '' : 's'}</Text>
                    <View style={{ width: 160 }}>
                      <Text variant="meta" tone={score < 80 ? color.saffron700 : color.teal700} style={{ fontFamily: font.bodySemi }}>Profile {score}%</Text>
                      <View style={{ height: 6, borderRadius: 3, backgroundColor: color.stone, marginTop: 4 }}>
                        <View style={{ width: `${score}%`, height: 6, borderRadius: 3, backgroundColor: score < 80 ? color.saffron600 : color.teal700 }} />
                      </View>
                    </View>
                  </Row>
                </Pressable>
              </Link>
            </View>
          );
        })}
      </Card>
    </ManagerShell>
  );
}
