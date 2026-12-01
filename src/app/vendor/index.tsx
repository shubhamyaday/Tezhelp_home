import { useState } from 'react';
import { Link } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Screen, Text, Card, Row, Button, SectionLabel, Pill, inr } from '@/components/ui';
import { useStore } from '@/data/store';
import { color, font } from '@/theme/tokens';

export default function VendorJobs() {
  const { requests, advanceJob, declineJob, vendors, vendorId, homes } = useStore();
  const [hindi, setHindi] = useState(false);
  const vendor = vendors.find((v) => v.id === vendorId);
  const mine = requests.filter((r) => r.vendorId === vendorId && r.jobStep);
  const offers = mine.filter((r) => r.jobStep === 'offered');
  const scheduled = mine.filter((r) => r.jobStep !== 'offered');
  const homeOf = (id: string) => homes.find((h) => h.id === id);
  const t = (en: string, hi: string) => (hindi ? hi : en);
  if (!vendor) {
    return (
      <Screen>
        <Text variant="h1">Vendor account not linked</Text>
        <Text tone={color.ink2}>Ask TezHelp ops to link this phone number to your vendor profile.</Text>
      </Screen>
    );
  }
  const earned = mine.filter((r) => r.status === 'completed').reduce((a, r) => a + (r.bill?.reduce((x, b) => x + b.amount, 0) ?? r.estimate ?? 0), 0);

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <View>
          <Text variant="small" tone={color.muted}>{vendor.name} · {vendor.person}</Text>
          <Text variant="h1">{t("Today's jobs", 'आज के काम')}</Text>
        </View>
        <Button label="EN · हिं" kind="secondary" size="m" accessibilityLabel="Switch language" onPress={() => setHindi(!hindi)} />
      </Row>

      <Row style={{ gap: 8 }}>
        <Card tone="dark" style={{ flex: 1 }}>
          <Text style={{ fontFamily: font.display, fontSize: 20 }} tone={color.mint}>{inr(Math.round(earned * 0.85))}</Text>
          <Text variant="meta" tone={color.onDarkMuted}>{t('earned', 'कमाई')}</Text>
        </Card>
        <Card style={{ flex: 1 }}>
          <Text style={{ fontFamily: font.display, fontSize: 20 }}>{vendor.rating}</Text>
          <Text variant="meta" tone={color.muted}>{t('rating', 'रेटिंग')}</Text>
        </Card>
        <Card style={{ flex: 1 }}>
          <Text style={{ fontFamily: font.display, fontSize: 20 }}>24 h</Text>
          <Text variant="meta" tone={color.muted}>{t('payout time', 'भुगतान')}</Text>
        </Card>
      </Row>

      {offers.map((r) => {
        const h = homeOf(r.homeId);
        return (
          <Card key={r.id} tone="warn" style={{ gap: 6, borderRadius: 16 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text variant="label" tone={color.saffron700}>{t('New job offer', 'नया काम')}</Text>
              <Text variant="meta" tone={color.saffron700} style={{ fontFamily: font.bodySemi }}>{t('Expires in 9 min', '9 मिनट बाकी')}</Text>
            </Row>
            <Text variant="bodyStrong" style={{ fontSize: 16 }}>{r.title}</Text>
            <Text variant="small" tone={color.ink2}>{h?.unit}, {h?.society} · {r.slot}</Text>
            <Text variant="small" tone={color.ink2}>{t('Payout', 'भुगतान')} {inr(r.estimate ?? 0)} + {t('parts at cost', 'पार्ट्स अलग')}</Text>
            <Row style={{ gap: 8, marginTop: 4 }}>
              <Button label={t('Accept', 'स्वीकार')} size="m" style={{ flex: 1 }} onPress={() => advanceJob(r.id)} />
              <Button label={t('Decline', 'मना करें')} kind="secondary" size="m" style={{ flex: 1 }} onPress={() => declineJob(r.id)} />
            </Row>
          </Card>
        );
      })}

      <View>
        <SectionLabel>{t('Scheduled', 'तय काम')}</SectionLabel>
        <View style={{ gap: 8 }}>
          {scheduled.length === 0 ? <Card><Text tone={color.muted}>{t('No jobs yet', 'अभी कोई काम नहीं')}</Text></Card> : null}
          {scheduled.map((r) => {
            const h = homeOf(r.homeId);
            const done = r.jobStep === 'submitted';
            return (
              <Link key={r.id} href={{ pathname: '/vendor/job/[id]', params: { id: r.id } }} asChild>
                <Pressable accessibilityRole="link">
                  <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <View style={{ flex: 1 }}>
                      <Text variant="smallStrong" style={{ fontSize: 14 }}>{r.title}</Text>
                      <Text variant="meta" tone={color.muted}>{h?.unit} · {h?.owners} · {r.slot ?? r.createdAt}</Text>
                    </View>
                    {done ? <Pill label={t('Paid', 'भुगतान हुआ')} bg={color.ink} fg="#fff" /> : <Pill label={t('Open', 'खोलें')} bg={color.blue50} fg={color.blue800} />}
                  </Card>
                </Pressable>
              </Link>
            );
          })}
        </View>
      </View>
    </Screen>
  );
}
