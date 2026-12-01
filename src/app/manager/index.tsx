import { useEffect, useMemo, useState } from 'react';
import { Link } from 'expo-router';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { ManagerShell } from '@/components/ManagerShell';
import { Text, Card, SectionLabel, Row, Button, StatusPill, Divider, Field } from '@/components/ui';
import { useStore } from '@/data/store';
import { color, font } from '@/theme/tokens';

function slotOptions() {
  const mk = (dayOffset: number, h1: number, h2: number, label: string) => {
    const a = new Date(); a.setDate(a.getDate() + dayOffset); a.setHours(h1, 0, 0, 0);
    const b = new Date(a); b.setHours(h2);
    return { label, start: a.toISOString(), end: b.toISOString() };
  };
  return [mk(0, 16, 18, 'Today 4–6 pm'), mk(1, 10, 12, 'Tomorrow 10–12'), mk(1, 16, 18, 'Tomorrow 4–6 pm')];
}

/** Visit times over the next two days (10 am – 6 pm), only future ones. */
function visitSlots() {
  const out: { label: string; start: string }[] = [];
  for (const day of [0, 1, 2]) {
    for (const h of [10, 12, 14, 16, 18]) {
      const a = new Date(); a.setDate(a.getDate() + day); a.setHours(h, 0, 0, 0);
      if (a.getTime() < Date.now() + 30 * 60_000) continue;
      const d = day === 0 ? 'Today' : day === 1 ? 'Tomorrow' : a.toLocaleDateString('en-IN', { weekday: 'short' });
      out.push({ label: `${d} ${h > 12 ? h - 12 : h} ${h >= 12 ? 'pm' : 'am'}`, start: a.toISOString() });
    }
  }
  return out.slice(0, 8);
}

export default function ManagerQueue() {
  const { requests, homes, vendors, proposeFix, triage, scheduleVisit, completeVisit, signOut, mode } = useStore();
  const vSlots = useMemo(visitSlots, []);
  const [vSlot, setVSlot] = useState(0);
  const { width } = useWindowDimensions();
  const wide = width >= 1100;
  const open = useMemo(
    () => requests.filter((r) => r.status !== 'completed').sort((a, b) => Number(!!b.slaAtRisk) - Number(!!a.slaAtRisk)),
    [requests],
  );
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined);
  const sel = requests.find((r) => r.id === selectedId) ?? open[0];
  const home = homes.find((h) => h.id === sel?.homeId);
  const slots = useMemo(slotOptions, []);

  const [vendorId, setVendorId] = useState<string | undefined>();
  const [estimate, setEstimate] = useState('');
  const [slot, setSlot] = useState(0);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState<'triage' | 'send' | 'visit' | null>(null);
  const [error, setError] = useState<string | null>(null);

  // reset the form when the selection changes
  useEffect(() => {
    if (!sel) return;
    setVendorId(sel.vendorId ?? vendors[0]?.id);
    setEstimate(sel.estimate ? String(sel.estimate) : '');
    setError(null);
  }, [sel?.id, sel?.vendorId, sel?.estimate, vendors]);

  const v = vendors.find((x) => x.id === vendorId);
  const firstName = home?.owners.split(' ')[0] ?? 'there';
  const draft = sel
    ? `Hi ${firstName}, about "${sel.title}": ${v ? `${v.name} (${v.rating}★)` : 'a vetted vendor'} can come ${slots[slot].label.toLowerCase()}${estimate ? `, about ₹${estimate}` : ''}. Shall I book?`
    : '';
  useEffect(() => setMessage(draft), [draft]);

  const kpis = [
    { v: String(open.length), l: 'open requests', c: color.ink },
    { v: String(open.filter((r) => r.slaAtRisk).length), l: 'SLA at risk', c: color.saffron700 },
    { v: String(open.filter((r) => r.status === 'awaiting_approval').length), l: 'awaiting family', c: color.ink },
    { v: String(homes.length), l: 'homes', c: color.teal700 },
  ];

  const isVisit = sel?.category === 'home_visit' || sel?.category === 'audit';
  const run = async (kind: 'triage' | 'send' | 'visit', fn: () => Promise<void>) => {
    setBusy(kind);
    setError(null);
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : 'Failed'); } finally { setBusy(null); }
  };

  return (
    <ManagerShell active="queue">
      <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <View>
          <Text variant="small" tone={color.muted}>{homes[0]?.society ?? 'Your homes'}</Text>
          <Text style={{ fontFamily: font.display, fontSize: 28 }}>Request queue</Text>
        </View>
        <Row style={{ gap: 10, flexWrap: 'wrap' }}>
          {kpis.map((k) => (
            <Card key={k.l} style={{ minWidth: 110, paddingVertical: 10 }}>
              <Text style={{ fontFamily: font.display, fontSize: 20 }} tone={k.c}>{k.v}</Text>
              <Text variant="meta" tone={color.muted}>{k.l}</Text>
            </Card>
          ))}
          {mode === 'live' ? <Button label="Sign out" kind="secondary" size="m" onPress={signOut} /> : null}
        </Row>
      </Row>

      <View style={{ flexDirection: wide ? 'row' : 'column', gap: 18, alignItems: 'flex-start' }}>
        <Card style={{ flex: wide ? 1 : undefined, alignSelf: 'stretch', paddingHorizontal: 0, paddingBottom: 0 }}>
          <View style={{ paddingHorizontal: 14 }}><SectionLabel>All homes · most urgent first</SectionLabel></View>
          {open.length === 0 ? <Text tone={color.muted} style={{ padding: 14 }}>Queue is clear.</Text> : null}
          {open.map((r, i) => {
            const on = r.id === sel?.id;
            return (
              <View key={r.id}>
                {i > 0 && <Divider />}
                <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => setSelectedId(r.id)}
                  style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center', padding: 14, backgroundColor: on ? '#F3F9F6' : '#fff' }}>
                  <Text variant="smallStrong" style={{ width: 64 }}>{homes.find((h) => h.id === r.homeId)?.unit}</Text>
                  <View style={{ flex: 1, minWidth: 180 }}>
                    <Text variant="small" style={{ fontSize: 14 }}>{r.title}</Text>
                    <Text variant="meta" tone={color.ink2}>{r.aiTriage}</Text>
                  </View>
                  <StatusPill status={r.status} managerView />
                  <Text variant="smallStrong" tone={r.slaAtRisk ? color.saffron700 : color.ink2} style={{ width: 72, textAlign: 'right' }}>{r.slaLabel}</Text>
                </Pressable>
              </View>
            );
          })}
        </Card>

        {sel ? (
          <View style={{ width: wide ? 380 : '100%', gap: 14 }}>
            <Card style={{ gap: 8 }}>
              <SectionLabel>{home?.unit} · {home?.owners}</SectionLabel>
              <Text variant="bodyStrong" style={{ fontSize: 15 }}>{sel.title}</Text>
              <Text variant="meta" tone={color.muted}>{sel.timeline[0]?.label} · {sel.timeline[0]?.at}</Text>
              <Row style={{ justifyContent: 'space-between' }}>
                <Text variant="small" tone={color.ink2} style={{ flex: 1 }}>AI: {sel.aiTriage}</Text>
                <Button label="Re-run AI" kind="tonal" size="m" loading={busy === 'triage'} onPress={() => run('triage', () => triage(sel.id))} />
              </Row>

              {isVisit && (sel.status === 'new' || sel.status === 'vendor_booked') ? (
                <>
                  <Divider />
                  <Text variant="label" tone={color.teal700}>{sel.status === 'new' ? 'Schedule the home visit' : 'Home visit'}</Text>
                  <Text variant="small" tone={sel.slaAtRisk ? color.saffron700 : color.ink2}>
                    {sel.status === 'new' ? `Membership started · must visit within 24 hours (${sel.slaLabel})` : `Booked: ${sel.slot ?? ''}`}
                  </Text>
                  <Row style={{ flexWrap: 'wrap', gap: 6 }}>
                    {vSlots.map((s, i) => (
                      <Pressable key={s.start} accessibilityRole="radio" accessibilityState={{ checked: vSlot === i }} onPress={() => setVSlot(i)}
                        style={{ minHeight: 36, paddingHorizontal: 10, borderRadius: 999, justifyContent: 'center', borderWidth: vSlot === i ? 2 : 1, borderColor: vSlot === i ? color.teal700 : color.lineStrong, backgroundColor: vSlot === i ? color.teal50 : '#fff' }}>
                        <Text variant="meta" style={{ fontFamily: font.bodySemi }}>{s.label}</Text>
                      </Pressable>
                    ))}
                  </Row>
                  <Row style={{ gap: 8, flexWrap: 'wrap' }}>
                    <Button label={sel.status === 'new' ? 'Book visit & tell family' : 'Reschedule'} size="m" disabled={!vSlots[vSlot]} loading={busy === 'visit'}
                      onPress={() => run('visit', () => scheduleVisit(sel.id, vSlots[vSlot].start))} />
                    {sel.status === 'vendor_booked' ? (
                      <Button label="Mark visit done" kind="secondary" size="m" loading={busy === 'visit'} onPress={() => run('visit', () => completeVisit(sel.id))} />
                    ) : null}
                  </Row>
                  <Text variant="meta" tone={color.muted}>During the visit, use "Open home profile" to add rooms and photograph appliance labels.</Text>
                </>
              ) : sel.status === 'new' ? (
                <>
                  <Divider />
                  <Text variant="label" tone={color.teal700}>Propose a fix</Text>
                  <Row style={{ flexWrap: 'wrap', gap: 6 }}>
                    {vendors.map((x) => (
                      <Pressable key={x.id} accessibilityRole="radio" accessibilityState={{ checked: x.id === vendorId }} onPress={() => setVendorId(x.id)}
                        style={{ minHeight: 36, paddingHorizontal: 10, borderRadius: 999, justifyContent: 'center', borderWidth: x.id === vendorId ? 2 : 1, borderColor: x.id === vendorId ? color.teal700 : color.lineStrong, backgroundColor: x.id === vendorId ? color.teal50 : '#fff' }}>
                        <Text variant="meta" style={{ fontFamily: font.bodySemi }}>{x.name}</Text>
                      </Pressable>
                    ))}
                  </Row>
                  <Row style={{ flexWrap: 'wrap', gap: 6 }}>
                    {slots.map((s, i) => (
                      <Pressable key={s.label} accessibilityRole="radio" accessibilityState={{ checked: slot === i }} onPress={() => setSlot(i)}
                        style={{ minHeight: 36, paddingHorizontal: 10, borderRadius: 999, justifyContent: 'center', borderWidth: slot === i ? 2 : 1, borderColor: slot === i ? color.teal700 : color.lineStrong, backgroundColor: slot === i ? color.teal50 : '#fff' }}>
                        <Text variant="meta" style={{ fontFamily: font.bodySemi }}>{s.label}</Text>
                      </Pressable>
                    ))}
                  </Row>
                  <Field label="Estimate (₹)" keyboardType="number-pad" value={estimate} onChangeText={(t) => setEstimate(t.replace(/\D/g, ''))} />
                  <Field label="Message to family" value={message} onChangeText={setMessage} multiline style={{ height: 96, paddingTop: 12, textAlignVertical: 'top' }} />
                  <Button label="Send to family" size="m" disabled={!vendorId || !Number(estimate)} loading={busy === 'send'}
                    onPress={() => run('send', () => proposeFix({ requestId: sel.id, vendorId: vendorId!, estimate: Number(estimate), slotStart: slots[slot].start, slotEnd: slots[slot].end, message }))} />
                </>
              ) : (
                <Text variant="smallStrong" tone={color.teal700}>
                  {sel.status === 'awaiting_approval' ? 'Sent · waiting for family approval' : `${sel.detail}`}
                </Text>
              )}
              {error ? <Text variant="small" tone={color.saffron700}>{error}</Text> : null}
              <Link href={{ pathname: '/manager/home/[id]', params: { id: sel.homeId } }} asChild>
                <Pressable accessibilityRole="link" style={{ minHeight: 44, justifyContent: 'center' }}>
                  <Text variant="smallStrong" tone={color.teal700}>Open home profile →</Text>
                </Pressable>
              </Link>
            </Card>
          </View>
        ) : null}
      </View>
    </ManagerShell>
  );
}
