import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { AdminShell, Input, ListCard, ListRow, Loading, Status, Toggle } from '@/components/admin';
import { Button, Card, Row, Text } from '@/components/ui';
import { adminApi, useAction, useLoad } from '@/data/admin';
import type { Setting } from '@/data/adminTypes';
import { color } from '@/theme/tokens';

/** Platform controls. Each switch or number here changes how the endpoints behave, and every change is audited. */

const SWITCHES: { key: string; title: string }[] = [
  { key: 'signups_open', title: 'New home sign-ups' },
  { key: 'whatsapp_auto_request', title: 'WhatsApp → automatic requests' },
  { key: 'ai_auto_triage', title: 'Automatic AI triage' },
  { key: 'auto_payouts', title: 'Automatic vendor payouts' },
];
const NUMBERS: { key: string; title: string; unit: string }[] = [
  { key: 'platform_fee_pct', title: 'Platform fee', unit: '% of each job (0–50)' },
  { key: 'bill_cap_pct', title: 'Bill cap over estimate', unit: '% (0–50)' },
  { key: 'offer_expiry_minutes', title: 'Vendor offer expires after', unit: 'minutes (5–240)' },
];
const SLA_KEYS = [['emergency', 'Emergency'], ['today', 'Today'], ['this_week', 'This week'], ['routine', 'Routine']] as const;

export default function Settings() {
  const settings = useLoad(() => adminApi.settings());
  const intervals = useLoad(() => adminApi.intervals());
  const act = useAction();
  const [nums, setNums] = useState<Record<string, string>>({});
  const [sla, setSla] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState('');
  const [iv, setIv] = useState<Record<string, string>>({});
  const [newIv, setNewIv] = useState({ category: '', months: '', label: '' });

  const get = (k: string): Setting | undefined => settings.data?.find((s) => s.key === k);
  useEffect(() => {
    if (!settings.data) return;
    setNums(Object.fromEntries(NUMBERS.map((n) => [n.key, String(get(n.key)?.value ?? '')])));
    const s = (get('sla_hours')?.value ?? {}) as Record<string, number>;
    setSla(Object.fromEntries(SLA_KEYS.map(([k]) => [k, String(s[k] ?? '')])));
    setBanner(String(get('banner')?.value ?? ''));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.data]);
  useEffect(() => { if (intervals.data) setIv(Object.fromEntries(intervals.data.map((i) => [i.category, String(i.months)]))); }, [intervals.data]);

  const save = async (key: string, value: unknown, done: string) => { if (await act.run(key, () => adminApi.setSetting(key, value), done)) settings.reload(); };

  return (
    <AdminShell active="settings" title="Controls" subtitle="Switches and numbers that change how TezHelp runs, effective immediately. Every change is written to the audit log.">
      <Status error={act.error} notice={act.notice} />
      <Loading loading={settings.loading && !settings.data} error={settings.error} onRetry={settings.reload} />
      {settings.data ? (
        <>
          <ListCard title="Switches">
            {SWITCHES.map((sw) => {
              const s = get(sw.key);
              if (!s) return null;
              return (
                <ListRow key={sw.key}>
                  <View style={{ flex: 1, minWidth: 220 }}>
                    <Text variant="smallStrong" style={{ fontSize: 14 }}>{sw.title}</Text>
                    <Text variant="meta" tone={color.muted}>{s.description} · changed {s.updatedAt}</Text>
                  </View>
                  <Text variant="meta" tone={s.value ? color.teal700 : color.saffron700}>{s.value ? 'On' : 'Off'}</Text>
                  <Toggle label={sw.title} value={!!s.value} disabled={act.busy === sw.key} onChange={(v) => save(sw.key, v, `${sw.title} turned ${v ? 'on' : 'off'}.`)} />
                </ListRow>
              );
            })}
          </ListCard>

          <ListCard title="Money and timing">
            {NUMBERS.map((n) => {
              const s = get(n.key);
              if (!s) return null;
              const changed = nums[n.key] !== String(s.value);
              return (
                <ListRow key={n.key}>
                  <View style={{ flex: 1, minWidth: 220 }}>
                    <Text variant="smallStrong" style={{ fontSize: 14 }}>{n.title}</Text>
                    <Text variant="meta" tone={color.muted}>{s.description}</Text>
                  </View>
                  <Input label={n.unit} style={{ flexBasis: 140, flexGrow: 0 }} keyboardType="number-pad" value={nums[n.key] ?? ''} onChangeText={(t) => setNums({ ...nums, [n.key]: t.replace(/\D/g, '') })} />
                  <Button label="Save" kind="secondary" size="m" disabled={!changed || nums[n.key] === ''} loading={act.busy === n.key}
                    onPress={() => save(n.key, Number(nums[n.key]), `${n.title} set to ${nums[n.key]}.`)} />
                </ListRow>
              );
            })}
          </ListCard>

          <Card style={{ gap: 12 }}>
            <Text variant="label" tone={color.muted}>Service levels: hours to propose a fix</Text>
            <Text variant="small" tone={color.ink2}>AI triage sets each new request's deadline from these. The manager queue and overview flag anything past it.</Text>
            <Row style={{ flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
              {SLA_KEYS.map(([k, label]) => (
                <Input key={k} label={`${label} (hours)`} keyboardType="number-pad" value={sla[k] ?? ''} onChangeText={(t) => setSla({ ...sla, [k]: t.replace(/\D/g, '') })} />
              ))}
              <Button label="Save service levels" kind="secondary" size="m" loading={act.busy === 'sla_hours'} disabled={SLA_KEYS.some(([k]) => !Number(sla[k]))}
                onPress={() => save('sla_hours', Object.fromEntries(SLA_KEYS.map(([k]) => [k, Number(sla[k])])), 'Service levels updated.')} />
            </Row>
          </Card>

          <Card style={{ gap: 12 }}>
            <Text variant="label" tone={color.muted}>Announcement banner</Text>
            <Text variant="small" tone={color.ink2}>Shown at the top of the family, manager and vendor apps, e.g. a festival schedule or an outage. Leave empty to hide it.</Text>
            <Row style={{ flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
              <Input label="Banner text" placeholder="e.g. Vendors are off on 25 Dec; emergencies still covered." value={banner} onChangeText={setBanner} style={{ flexBasis: 420 }} />
              <Button label="Publish" kind="secondary" size="m" loading={act.busy === 'banner'} disabled={banner === String(get('banner')?.value ?? '')}
                onPress={() => save('banner', banner.trim(), banner.trim() ? 'Banner is live in all apps.' : 'Banner removed.')} />
            </Row>
          </Card>
        </>
      ) : null}

      <Loading loading={intervals.loading && !intervals.data} error={intervals.error} onRetry={intervals.reload} />
      {intervals.data ? (
        <ListCard title="Maintenance intervals (drive every home's plan)" count={intervals.data.length}>
          {intervals.data.map((i) => (
            <ListRow key={i.category}>
              <View style={{ flex: 1, minWidth: 180 }}>
                <Text variant="smallStrong" style={{ fontSize: 14 }}>{i.label}</Text>
                <Text variant="meta" tone={color.muted}>{i.category}</Text>
              </View>
              <Input label="Every (months)" style={{ flexBasis: 120, flexGrow: 0 }} keyboardType="number-pad" value={iv[i.category] ?? ''} onChangeText={(t) => setIv({ ...iv, [i.category]: t.replace(/\D/g, '') })} />
              <Button label="Save" kind="secondary" size="m" disabled={iv[i.category] === String(i.months) || !Number(iv[i.category])} loading={act.busy === `iv-${i.category}`}
                onPress={async () => { if (await act.run(`iv-${i.category}`, () => adminApi.setInterval(i.category, Number(iv[i.category]), i.label), `${i.label}: every ${iv[i.category]} months.`)) intervals.reload(); }} />
            </ListRow>
          ))}
          <ListRow>
            <Input label="New category" placeholder="e.g. sofa_cleaning" value={newIv.category} onChangeText={(category) => setNewIv({ ...newIv, category: category.toLowerCase().replace(/\s+/g, '_') })} />
            <Input label="Label" placeholder="Sofa cleaning" value={newIv.label} onChangeText={(label) => setNewIv({ ...newIv, label })} />
            <Input label="Months" style={{ flexBasis: 100, flexGrow: 0 }} keyboardType="number-pad" value={newIv.months} onChangeText={(m) => setNewIv({ ...newIv, months: m.replace(/\D/g, '') })} />
            <Button label="Add" size="m" disabled={!newIv.category || !newIv.label || !Number(newIv.months)} loading={act.busy === 'iv-new'}
              onPress={async () => { if (await act.run('iv-new', () => adminApi.setInterval(newIv.category, Number(newIv.months), newIv.label), `${newIv.label} added.`)) { setNewIv({ category: '', months: '', label: '' }); intervals.reload(); } }} />
          </ListRow>
        </ListCard>
      ) : null}
    </AdminShell>
  );
}
