import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Image, Linking, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { Feather } from '@expo/vector-icons';
import { Screen, Text, Card, SectionLabel, Row, Button, Field, inr } from '@/components/ui';
import { useStore } from '@/data/store';
import type { JobStep } from '@/data/types';
import { color } from '@/theme/tokens';

const STEPS: { key: JobStep; label: string }[] = [
  { key: 'accepted', label: 'Accepted' },
  { key: 'on_the_way', label: 'On the way' },
  { key: 'working', label: 'Working' },
  { key: 'submitted', label: 'Submitted' },
];

export default function VendorJob() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { requestById, advanceJob, submitJob, homes, appliances } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const r = requestById(id);
  const [before, setBefore] = useState<string | null>(null);
  const [after, setAfter] = useState<string | null>(null);
  const [amount, setAmount] = useState(String(r?.estimate ?? ''));

  if (!r || !r.jobStep) {
    return (
      <Screen>
        <Text variant="h1">Job not found</Text>
        <Button label="Back to jobs" onPress={() => router.replace('/vendor')} />
      </Screen>
    );
  }

  const home = homes.find((h) => h.id === r.homeId);
  const houseNotes = appliances.filter((a) => a.homeId === r.homeId).length;
  const idx = STEPS.findIndex((s) => s.key === r.jobStep);

  const pick = async (set: (uri: string) => void) => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    const res = perm.granted
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.6 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6 });
    if (!res.canceled && res.assets[0]) set(res.assets[0].uri);
  };

  const cta: Record<JobStep, { label: string; ready: boolean }> = {
    offered: { label: 'Accept job', ready: true },
    accepted: { label: "I'm on the way", ready: true },
    on_the_way: { label: "I've arrived · start work", ready: true },
    working: { label: 'Submit proof and bill', ready: !!before && !!after && Number(amount) > 0 },
    submitted: { label: 'Back to jobs', ready: true },
  };
  const c = cta[r.jobStep];
  const onCta = async () => {
    if (r.jobStep === 'submitted') return router.replace('/vendor');
    setBusy(true);
    setError(null);
    try {
      if (r.jobStep === 'working') await submitJob(r.id, Number(amount), before!, after!);
      else await advanceJob(r.id);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Something went wrong';
      setError(msg.includes('bill_exceeds_estimate') ? 'Bill is more than 20% over the approved estimate. Call your manager first.' : msg);
    } finally {
      setBusy(false);
    }
  };

  const PhotoSlot = ({ label, uri, onPress }: { label: string; uri: string | null; onPress: () => void }) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={uri ? `Retake ${label}` : `Add ${label}`}
      onPress={onPress}
      style={{ flex: 1, height: 96, borderRadius: 10, borderWidth: 1.5, borderStyle: 'dashed', borderColor: uri ? color.teal700 : '#B9BDC4', backgroundColor: uri ? color.teal50 : color.canvas, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}
    >
      {uri ? <Image source={{ uri }} style={{ position: 'absolute', width: '100%', height: '100%' }} /> : null}
      <Text variant="smallStrong" tone={color.ink2}>{uri ? `${label} ✓` : `+ ${label}`}</Text>
    </Pressable>
  );

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: color.canvas }}>
      <Row style={{ backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: color.line, paddingHorizontal: 8, paddingVertical: 10 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to jobs" onPress={() => router.replace('/vendor')} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Feather name="chevron-left" size={24} color={color.ink} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">{r.title}</Text>
          <Text variant="meta" tone={color.muted}>Job #{r.id} · {r.slot}</Text>
        </View>
      </Row>

      <Screen edges={[]} contentStyle={{ paddingTop: 14, gap: 14 }}>
        <Row style={{ gap: 6 }}>
          {STEPS.map((s, i) => (
            <View key={s.key} style={{ flex: 1 }}>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: i <= idx ? color.teal700 : color.photo }} />
              <Text variant="meta" tone={i <= idx ? color.teal900 : color.muted} style={{ fontSize: 11, marginTop: 4 }}>{s.label}</Text>
            </View>
          ))}
        </Row>

        <Card style={{ gap: 4 }}>
          <SectionLabel>Customer</SectionLabel>
          <Text variant="bodyStrong">{home?.owners} · {home?.unit}, {home?.society}</Text>
          <Text variant="small" tone={color.ink2}>Show job code {r.id} at the gate</Text>
          <Row style={{ gap: 8, marginTop: 6 }}>
            <Button label="Navigate" kind="secondary" size="m" style={{ flex: 1 }} onPress={() => Linking.openURL(`https://maps.google.com/?q=${encodeURIComponent(home?.society ?? '')}`)} />
            <Button label="Call via TezHelp" kind="secondary" size="m" style={{ flex: 1 }} />
          </Row>
        </Card>

        <Card>
          <SectionLabel>Job notes from manager</SectionLabel>
          <Text variant="small" tone={color.ink2}>{[`${r.aiTriage}.`, home?.notes, `Pre-approved up to ${inr(r.estimate ?? 0)}.`, houseNotes ? `${houseNotes} appliances on file for this home.` : ''].filter(Boolean).join(' ')}</Text>
        </Card>

        {r.jobStep === 'working' ? (
          <Card style={{ gap: 10 }}>
            <SectionLabel>Proof of work</SectionLabel>
            <Row style={{ gap: 8 }}>
              <PhotoSlot label="Before photo" uri={before} onPress={() => pick(setBefore)} />
              <PhotoSlot label="After photo" uri={after} onPress={() => pick(setAfter)} />
            </Row>
            <Field label="Final bill (₹)" keyboardType="number-pad" value={amount} onChangeText={(v) => setAmount(v.replace(/\D/g, ''))} />
          </Card>
        ) : null}

        {r.jobStep === 'submitted' ? (
          <Card tone="teal">
            <Text variant="bodyStrong" tone={color.teal900}>Submitted. Payout within 24 h.</Text>
            <Text variant="small" tone="#24433C">The manager will confirm with the customer.</Text>
          </Card>
        ) : null}
      </Screen>

      <View style={{ backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: color.line, padding: 16 }}>
        {error ? <Text variant="small" tone={color.saffron700} style={{ marginBottom: 8 }}>{error}</Text> : null}
        <Button label={c.label} kind={r.jobStep === 'submitted' ? 'dark' : 'primary'} disabled={!c.ready} loading={busy} onPress={onCta} />
      </View>
    </SafeAreaView>
  );
}
