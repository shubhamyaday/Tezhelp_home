import { useEffect, useMemo, useState } from 'react';
import { Redirect, router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Screen, Text, Card, Button, Field, Row, SectionLabel } from '@/components/ui';
import { useStore } from '@/data/store';
import type { HouseholdItem, RoomKind, Society } from '@/data/types';
import { color } from '@/theme/tokens';

/** P3 on the design canvas: the family starts the home profile in ~5 minutes. */

const ITEMS: { category: string; label: string }[] = [
  { category: 'ac', label: 'AC' }, { category: 'geyser', label: 'Geyser' }, { category: 'ro', label: 'RO purifier' },
  { category: 'fridge', label: 'Fridge' }, { category: 'washing_machine', label: 'Washing machine' }, { category: 'chimney', label: 'Chimney' },
  { category: 'microwave', label: 'Microwave' }, { category: 'tv', label: 'TV' }, { category: 'inverter', label: 'Inverter' },
  { category: 'dishwasher', label: 'Dishwasher' }, { category: 'water_pump', label: 'Water pump' }, { category: 'car', label: 'Car' },
];

const roomsFor = (bhk: number): { kind: RoomKind; name: string }[] => [
  ...Array.from({ length: bhk }, (_, i) => ({ kind: 'bedroom' as RoomKind, name: i === 0 ? 'Master bedroom' : `Bedroom ${i + 1}` })),
  ...Array.from({ length: Math.max(1, bhk - (bhk > 2 ? 0 : 1)) }, (_, i) => ({ kind: 'bathroom' as RoomKind, name: `Bathroom ${i + 1}` })),
  { kind: 'kitchen', name: 'Kitchen' }, { kind: 'living', name: 'Living room' }, { kind: 'balcony', name: 'Balcony' }, { kind: 'utility', name: 'Utility' },
];

function auditSlots() {
  const out: { label: string; iso: string }[] = [];
  const d = new Date();
  for (let day = 2; out.length < 4; day++) {
    const base = new Date(d.getFullYear(), d.getMonth(), d.getDate() + day);
    for (const h of [10, 16]) {
      const s = new Date(base); s.setHours(h, 0, 0, 0);
      out.push({ label: `${s.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })} · ${h === 10 ? '10–11 am' : '4–5 pm'}`, iso: s.toISOString() });
    }
  }
  return out.slice(0, 4);
}

export default function Setup() {
  const { signedIn, homeId, searchSocieties, createHome, joinWaitlist } = useStore();
  const [waitlisted, setWaitlisted] = useState(false);
  const [step, setStep] = useState(0);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Society[]>([]);
  const [society, setSociety] = useState<Society | null>(null);
  const [tower, setTower] = useState('');
  const [unit, setUnit] = useState('');
  const [bhk, setBhk] = useState(3);
  const [kind, setKind] = useState<'owner' | 'tenant'>('owner');
  const [household, setHousehold] = useState({ adults: 2, kids: 0, pets: '' });
  const [items, setItems] = useState<Record<string, number>>({ ac: 2, geyser: 1, ro: 1, fridge: 1, washing_machine: 1 });
  const slots = useMemo(auditSlots, []);
  const [slot, setSlot] = useState(0);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (q.trim().length < 2 || society?.name === q) return;
    const t = setTimeout(() => searchSocieties(q).then(setResults).catch(() => setResults([])), 250);
    return () => clearTimeout(t);
  }, [q, society, searchSocieties]);

  if (!signedIn) return <Redirect href="/sign-in" />;
  if (homeId && step === 0) return <Redirect href="/family/home" />;

  const canNext = [!!society && society.inService !== false && unit.trim().length > 0, true, true, consent][step];

  const finish = async () => {
    setBusy(true);
    setError(null);
    try {
      const list: HouseholdItem[] = Object.entries(items).filter(([, n]) => n > 0).map(([category, count]) => ({ category, count }));
      await createHome({
        societyId: society!.id, tower: tower.trim(), unit: unit.trim(), bhk, kind, ...household,
        rooms: roomsFor(bhk), items: list, auditSlot: slots[slot].iso,
      });
      router.replace('/family/home');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Something went wrong';
      setError(msg.includes('home_exists') ? 'This home is already on TezHelp. Ask the owner or your manager to add you.' : msg);
    } finally {
      setBusy(false);
    }
  };

  const Chip = ({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) => (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress}
      style={{ minHeight: 44, paddingHorizontal: 16, borderRadius: 999, justifyContent: 'center', borderWidth: on ? 2 : 1, borderColor: on ? color.teal700 : color.lineStrong, backgroundColor: on ? color.teal50 : '#fff' }}>
      <Text variant="smallStrong" tone={on ? color.teal900 : color.ink} style={{ fontSize: 14 }}>{label}</Text>
    </Pressable>
  );

  const Stepper = ({ label, value, set }: { label: string; value: number; set: (n: number) => void }) => (
    <Row style={{ minHeight: 48, justifyContent: 'space-between' }}>
      <Text>{label}</Text>
      <Row style={{ gap: 6 }}>
        <Button label="–" kind="secondary" size="m" accessibilityLabel={`Fewer ${label}`} onPress={() => set(Math.max(0, value - 1))} style={{ width: 44, paddingHorizontal: 0 }} />
        <Text variant="bodyStrong" style={{ width: 24, textAlign: 'center' }}>{value}</Text>
        <Button label="+" kind="secondary" size="m" accessibilityLabel={`More ${label}`} onPress={() => set(value + 1)} style={{ width: 44, paddingHorizontal: 0 }} />
      </Row>
    </Row>
  );

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: color.canvas }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 16 }}>
        <Row style={{ gap: 6 }}>
          {[0, 1, 2, 3].map((i) => <View key={i} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i <= step ? color.teal700 : color.photo }} />)}
        </Row>
        <Text variant="meta" tone={color.muted} style={{ marginTop: 8 }}>Step {step + 1} of 4</Text>
      </View>

      <Screen edges={[]} contentStyle={{ paddingTop: 12 }}>
        {step === 0 ? (
          <>
            <Text variant="h1">Where's your home?</Text>
            <Text variant="small" tone={color.ink2}>We're live in premium societies on Golf Course Road, Gurugram.</Text>
            <Field label="Society or building" placeholder="Society name or sector, e.g. DLF Park Place" value={q} onChangeText={(v) => { setQ(v); setSociety(null); }} />
            {!society && results.map((r) => (
              <Pressable key={r.id} accessibilityRole="button" onPress={() => { setSociety(r); setQ(r.name); setResults([]); setWaitlisted(false); }}>
                <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ flex: 1 }}><Text variant="bodyStrong">{r.name}</Text><Text variant="meta" tone={color.muted}>{r.locality}, {r.city}</Text></View>
                  {r.inService ? (
                    <View style={{ backgroundColor: color.teal50, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }}><Text variant="meta" tone={color.teal900} style={{ fontSize: 11 }}>Available</Text></View>
                  ) : (
                    <Text variant="meta" tone={color.muted} style={{ fontSize: 11 }}>Coming soon</Text>
                  )}
                </Card>
              </Pressable>
            ))}
            {society && society.inService === false ? (
              <Card tone="warn" style={{ gap: 8 }}>
                <Text variant="bodyStrong">We're not in {society.name} yet</Text>
                <Text variant="small" tone={color.ink2}>TezHelp is starting with Golf Course Road. Join the waitlist and we'll message you the day we open in your society.</Text>
                <Button label={waitlisted ? "You're on the waitlist ✓" : 'Join the waitlist'} size="m" disabled={waitlisted}
                  onPress={() => joinWaitlist(society.id).then(() => setWaitlisted(true)).catch(() => setWaitlisted(true))} />
              </Card>
            ) : null}
            {society?.homesOnTezHelp ? (
              <Card tone="teal">
                <Text variant="smallStrong" tone={color.teal900} style={{ fontSize: 14 }}>{society.homesOnTezHelp} homes here already use TezHelp</Text>
                <Text variant="meta" tone="#24433C">We know this building's water, power and lift setup.</Text>
              </Card>
            ) : null}
            <Row style={{ gap: 10, alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}><Field label="Tower / block" placeholder="A" value={tower} onChangeText={setTower} autoCapitalize="characters" /></View>
              <View style={{ flex: 1 }}><Field label="Flat no." placeholder="1204" value={unit} onChangeText={setUnit} keyboardType="number-pad" /></View>
            </Row>
          </>
        ) : null}

        {step === 1 ? (
          <>
            <Text variant="h1">Tell us about {tower ? `${tower}-` : ''}{unit}</Text>
            <SectionLabel>Type</SectionLabel>
            <Row style={{ flexWrap: 'wrap', gap: 8 }}>
              {[1, 2, 3, 4].map((n) => <Chip key={n} on={bhk === n} label={n === 4 ? '4+ / villa' : `${n} BHK`} onPress={() => setBhk(n)} />)}
            </Row>
            <SectionLabel>You</SectionLabel>
            <Row style={{ gap: 8 }}>
              <Chip on={kind === 'owner'} label="Own it" onPress={() => setKind('owner')} />
              <Chip on={kind === 'tenant'} label="Rent it" onPress={() => setKind('tenant')} />
            </Row>
            <SectionLabel>Who lives here</SectionLabel>
            <Card style={{ paddingVertical: 4 }}>
              <Stepper label="Adults" value={household.adults} set={(n) => setHousehold({ ...household, adults: Math.max(1, n) })} />
              <Stepper label="Kids" value={household.kids} set={(n) => setHousehold({ ...household, kids: n })} />
            </Card>
            <Field label="Pets (optional)" placeholder="e.g. 1 dog" value={household.pets} onChangeText={(v) => setHousehold({ ...household, pets: v })} />
          </>
        ) : null}

        {step === 2 ? (
          <>
            <Text variant="h1">What's in your home?</Text>
            <Text variant="small" tone={color.ink2}>Tap to add, tap again for more. We'll photograph labels on the audit, so no model numbers needed now.</Text>
            <Row style={{ flexWrap: 'wrap', gap: 8 }}>
              {ITEMS.map((it) => {
                const n = items[it.category] ?? 0;
                return (
                  <Pressable key={it.category} accessibilityRole="button" accessibilityLabel={`${it.label}, ${n}`}
                    onPress={() => setItems({ ...items, [it.category]: n >= 3 ? 0 : n + 1 })}
                    style={{ width: '31%', minHeight: 64, borderRadius: 12, alignItems: 'center', justifyContent: 'center', padding: 4, borderWidth: n ? 2 : 1, borderColor: n ? color.teal700 : color.lineStrong, backgroundColor: n ? color.teal50 : '#fff' }}>
                    <Text variant="smallStrong" style={{ textAlign: 'center' }}>{it.label}{n > 1 ? ` ×${n}` : ''}</Text>
                  </Pressable>
                );
              })}
            </Row>
          </>
        ) : null}

        {step === 3 ? (
          <>
            <Text variant="h1">Book your free home audit</Text>
            <Text variant="small" tone={color.ink2}>Your home manager visits for about 60 minutes to complete your home profile.</Text>
            {slots.map((s, i) => (
              <Pressable key={s.iso} accessibilityRole="radio" accessibilityState={{ checked: slot === i }} onPress={() => setSlot(i)}
                style={{ minHeight: 56, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 12, backgroundColor: '#fff', borderWidth: slot === i ? 2 : 1, borderColor: slot === i ? color.teal700 : color.lineStrong }}>
                <Text variant="bodyStrong">{s.label}</Text>
              </Pressable>
            ))}
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: consent }} onPress={() => setConsent(!consent)} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', minHeight: 44 }}>
              <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: consent ? color.teal700 : '#B9BDC4', backgroundColor: consent ? color.teal700 : '#fff', marginTop: 1, alignItems: 'center', justifyContent: 'center' }}>
                {consent ? <Text tone="#fff" style={{ fontSize: 13, lineHeight: 16 }}>✓</Text> : null}
              </View>
              <Text variant="small" tone={color.ink2} style={{ flex: 1 }}>
                I agree that the home's record (appliances, systems, service history) stays with the address after I move out. My personal details, staff, bills and documents leave with me.
              </Text>
            </Pressable>
            {error ? <Text variant="small" tone={color.saffron700}>{error}</Text> : null}
          </>
        ) : null}
      </Screen>

      <Row style={{ backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: color.line, padding: 16, gap: 8 }}>
        {step > 0 ? <Button label="Back" kind="secondary" style={{ width: 96 }} onPress={() => setStep(step - 1)} /> : null}
        <Button label={step === 3 ? 'Confirm audit' : 'Continue'} style={{ flex: 1 }} disabled={!canNext} loading={busy}
          onPress={() => (step === 3 ? finish() : setStep(step + 1))} />
      </Row>
    </SafeAreaView>
  );
}
