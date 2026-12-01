import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Screen, Text, Card, SectionLabel, Row, Button, Divider, inr } from '@/components/ui';
import { useStore } from '@/data/store';
import { color, font } from '@/theme/tokens';

export default function Account() {
  const { plan, plans, setPlan, wallet, signOut, addMoney, homes, homeId } = useStore();
  const home = homes.find((h) => h.id === homeId);
  const rows = [
    ['Home address', home ? `${home.unit}, ${home.society}` : '—'],
    ['Family members', '3'],
    ['Payment method', 'UPI · ananya@okbank'],
    ['Help & support', ''],
  ];

  return (
    <Screen>
      <Text variant="h1">Plan & wallet</Text>

      <Card tone="dark" style={{ borderRadius: 16, gap: 12 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text variant="small" tone={color.onDarkMuted}>TezHelp wallet</Text>
          <Text variant="meta" tone={color.mint} style={{ fontFamily: font.bodySemi }}>Auto top-up on</Text>
        </Row>
        <Text style={{ fontFamily: font.display, fontSize: 32 }} tone="#fff">{inr(wallet)}</Text>
        <Row style={{ gap: 8 }}>
          <Pressable accessibilityRole="button" onPress={() => addMoney(2000)} style={{ flex: 1, height: 44, borderRadius: 10, backgroundColor: color.mint, alignItems: 'center', justifyContent: 'center' }}>
            <Text variant="smallStrong" style={{ fontSize: 14 }}>Add ₹2,000</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={{ flex: 1, height: 44, borderRadius: 10, borderWidth: 1, borderColor: '#3A3E46', alignItems: 'center', justifyContent: 'center' }}>
            <Text variant="smallStrong" tone="#fff" style={{ fontSize: 14 }}>Statement</Text>
          </Pressable>
        </Row>
      </Card>

      <View>
        <SectionLabel>Your plan</SectionLabel>
        <View style={{ gap: 8 }}>
          {plans.map((p) => {
            const on = plan === p.id;
            return (
              <Pressable
                key={p.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                onPress={() => setPlan(p.id)}
                style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, backgroundColor: '#fff', borderRadius: 14, padding: 14, borderWidth: on ? 2 : 1, borderColor: on ? color.teal700 : color.line }}
              >
                <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: on ? color.teal700 : '#B9BDC4', alignItems: 'center', justifyContent: 'center' }}>
                  {on ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color.teal700 }} /> : null}
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Row style={{ gap: 6 }}>
                    <Text variant="bodyStrong">{p.name}</Text>
                    {p.highlight ? <View style={{ backgroundColor: color.teal50, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}><Text variant="meta" tone={color.teal900} style={{ fontSize: 11 }}>Most popular</Text></View> : null}
                  </Row>
                  <Text variant="meta" tone={color.muted}>{p.description}</Text>
                  {(on || p.highlight) && p.benefits?.length ? (
                    <View style={{ gap: 3, marginTop: 6 }}>
                      {p.benefits.map((b) => (
                        <Row key={b} style={{ gap: 6, alignItems: 'flex-start' }}>
                          <Text variant="meta" tone={color.teal700}>✓</Text>
                          <Text variant="meta" tone={color.ink2} style={{ flex: 1 }}>{b}</Text>
                        </Row>
                      ))}
                    </View>
                  ) : null}
                </View>
                <Text style={{ fontFamily: font.display, fontSize: 16 }}>{inr(p.pricePerMonth)}/mo</Text>
              </Pressable>
            );
          })}
        </View>
        <Text variant="meta" tone={color.muted} style={{ marginTop: 8 }}>Renews 1 Jan via UPI AutoPay · cancel anytime</Text>
      </View>

      <View>
        <SectionLabel>Account</SectionLabel>
        <Card style={{ padding: 0 }}>
          {rows.map(([k, v], i) => (
            <View key={k}>
              {i > 0 && <Divider />}
              <Row style={{ minHeight: 48, paddingHorizontal: 14, justifyContent: 'space-between' }}>
                <Text variant="small" style={{ fontSize: 14 }}>{k}</Text>
                <Text variant="small" tone={color.muted}>{v}</Text>
              </Row>
            </View>
          ))}
        </Card>
      </View>

      <Button label="Sign out" kind="secondary" onPress={() => { signOut(); router.replace('/'); }} />
    </Screen>
  );
}
