import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Image, Pressable, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ManagerShell } from '@/components/ManagerShell';
import { Text, Card, SectionLabel, Row, Button, Field } from '@/components/ui';
import { useStore } from '@/data/store';
import type { LabelFields } from '@/data/types';
import { color, font } from '@/theme/tokens';

/** P4 on the design canvas: room-by-room audit, snap the label, AI pre-fills, manager confirms. */

const ROOMS = ['Master bedroom', 'Bedroom 2', 'Bedroom 3', 'Living room', 'Kitchen', 'Bathroom 1', 'Bathroom 2', 'Balcony', 'Utility'];
const EMPTY: LabelFields = { category: null, brand: null, model: null, serial: null, capacity: null, manufactured_on: null };
const FIELDS: { key: keyof LabelFields; label: string; hint?: string }[] = [
  { key: 'category', label: 'Type', hint: 'ac, geyser, ro, fridge…' },
  { key: 'brand', label: 'Brand' },
  { key: 'model', label: 'Model' },
  { key: 'serial', label: 'Serial' },
  { key: 'capacity', label: 'Capacity', hint: '1.5 ton, 25 L' },
  { key: 'manufactured_on', label: 'Manufactured', hint: 'YYYY-MM-DD' },
];

export default function Audit() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { homes, completeness, appliances, readLabel, saveAsset } = useStore();
  const home = homes.find((h) => h.id === id);
  const [room, setRoom] = useState(ROOMS[0]);
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoPath, setPhotoPath] = useState<string | null>(null);
  const [fields, setFields] = useState<LabelFields>(EMPTY);
  const [confidence, setConfidence] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [lastService, setLastService] = useState('');
  const [busy, setBusy] = useState<'read' | 'save' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string[]>([]);

  if (!home) return <ManagerShell active="homes"><Text variant="h1">Home not found</Text></ManagerShell>;
  const score = completeness[home.id] ?? 0;

  const snap = async () => {
    setError(null);
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    const res = perm.granted
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
    if (res.canceled || !res.assets[0]) return;
    setPhoto(res.assets[0].uri);
    setBusy('read');
    try {
      const r = await readLabel(home.id, res.assets[0].uri);
      setFields({ ...EMPTY, ...r.fields });
      setPhotoPath(r.photoPath);
      setConfidence(r.fields.confidence ?? null);
    } catch (e) {
      setError(`Couldn't read the label (${e instanceof Error ? e.message : 'error'}). Type the details instead.`);
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    setBusy('save');
    setError(null);
    try {
      await saveAsset({ ...fields, homeId: home.id, roomName: room, notes, lastServiceOn: lastService || null, labelPhotoPath: photoPath });
      setSaved([...saved, `${fields.brand ?? ''} ${fields.category ?? 'item'} · ${room}`.trim()]);
      setPhoto(null); setPhotoPath(null); setFields(EMPTY); setNotes(''); setLastService(''); setConfidence(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setBusy(null);
    }
  };

  return (
    <ManagerShell active="homes">
      <Card tone="dark" style={{ gap: 10 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <View>
            <Text variant="meta" tone={color.onDarkMuted}>Audit · {home.unit} · {home.owners}</Text>
            <Text style={{ fontFamily: font.display, fontSize: 22 }} tone="#fff">{room}</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ fontFamily: font.display, fontSize: 22 }} tone={color.mint}>{score}</Text>
            <Text variant="meta" tone={color.onDarkMuted}>profile score</Text>
          </View>
        </Row>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: '#2E3138' }}>
          <View style={{ width: `${score}%`, height: 6, borderRadius: 3, backgroundColor: color.mint }} />
        </View>
      </Card>

      <View>
        <SectionLabel>Room</SectionLabel>
        <Row style={{ flexWrap: 'wrap', gap: 6 }}>
          {ROOMS.map((r) => (
            <Pressable key={r} accessibilityRole="radio" accessibilityState={{ checked: r === room }} onPress={() => setRoom(r)}
              style={{ minHeight: 40, paddingHorizontal: 12, borderRadius: 999, justifyContent: 'center', borderWidth: r === room ? 2 : 1, borderColor: r === room ? color.teal700 : color.lineStrong, backgroundColor: r === room ? color.teal50 : '#fff' }}>
              <Text variant="meta" style={{ fontFamily: font.bodySemi }}>{r}</Text>
            </Pressable>
          ))}
        </Row>
      </View>

      <Pressable accessibilityRole="button" accessibilityLabel="Photograph appliance label" onPress={snap}
        style={{ height: 160, borderRadius: 14, backgroundColor: color.darkRaised, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        {photo ? <Image source={{ uri: photo }} style={{ position: 'absolute', width: '100%', height: '100%', opacity: 0.6 }} /> : null}
        <View style={{ position: 'absolute', left: 40, right: 40, top: 24, bottom: 24, borderWidth: 2, borderStyle: 'dashed', borderColor: color.mint, borderRadius: 8 }} />
        <Text variant="bodyStrong" tone="#fff">{busy === 'read' ? 'Reading label…' : photo ? 'Retake label photo' : 'Snap the appliance label'}</Text>
      </Pressable>

      <Card style={{ gap: 10 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <SectionLabel>{confidence ? 'Read from label · check & confirm' : 'Appliance details'}</SectionLabel>
          {confidence ? <Text variant="meta" tone={confidence === 'high' ? color.teal700 : color.saffron700}>AI confidence: {confidence}</Text> : null}
        </Row>
        <Row style={{ flexWrap: 'wrap', gap: 10 }}>
          {FIELDS.map((f) => (
            <View key={f.key} style={{ flexBasis: 220, flexGrow: 1 }}>
              <Field label={f.label} placeholder={f.hint} value={(fields[f.key] as string) ?? ''} onChangeText={(t) => setFields({ ...fields, [f.key]: t || null })} autoCapitalize="none" />
            </View>
          ))}
          <View style={{ flexBasis: 220, flexGrow: 1 }}>
            <Field label="Last serviced (if family knows)" placeholder="YYYY-MM-DD" value={lastService} onChangeText={setLastService} />
          </View>
        </Row>
        <Field label="Note for future vendors" placeholder="e.g. drain pipe runs behind the wardrobe" value={notes} onChangeText={setNotes} />
        {error ? <Text variant="small" tone={color.saffron700}>{error}</Text> : null}
        <Row style={{ gap: 8 }}>
          <Button label="Save · next item" style={{ flex: 1 }} disabled={!fields.category} loading={busy === 'save'} onPress={save} />
          <Button label="Finish audit" kind="secondary" onPress={() => router.replace({ pathname: '/manager/home/[id]', params: { id: home.id } })} />
        </Row>
      </Card>

      <Card>
        <SectionLabel>Saved this visit ({saved.length}) · on file: {appliances.filter((a) => a.homeId === home.id).length}</SectionLabel>
        {saved.length === 0 ? <Text variant="small" tone={color.muted}>Nothing yet. Start with the room you're in.</Text> : saved.map((s, i) => <Text key={i} variant="small">✓ {s}</Text>)}
      </Card>
    </ManagerShell>
  );
}
