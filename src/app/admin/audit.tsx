import { useState } from 'react';
import { View } from 'react-native';
import { AdminShell, ListCard, ListRow, Loading, Search } from '@/components/admin';
import { Button, Text } from '@/components/ui';
import { adminApi, useLoad } from '@/data/admin';
import { color } from '@/theme/tokens';

/** Read-only record of every admin action: who, what, when, from → to. */
export default function Audit() {
  const log = useLoad(() => adminApi.audit());
  const [q, setQ] = useState('');
  const s = q.trim().toLowerCase();
  const rows = (log.data ?? []).filter((a) => !s || `${a.actor} ${a.action} ${a.target} ${a.details}`.toLowerCase().includes(s));

  return (
    <AdminShell active="audit" title="Audit log" subtitle="Every admin action, newest first. Entries can't be edited or deleted."
      actions={<Button label="Refresh" kind="secondary" size="m" onPress={log.reload} />}>
      <Search value={q} onChange={setQ} placeholder="Search action, person or target" />
      <Loading loading={log.loading && !log.data} error={log.error} onRetry={log.reload} />
      {log.data ? (
        <ListCard title="Entries" count={rows.length} empty="No entries match.">
          {rows.map((a) => (
            <ListRow key={a.id}>
              <Text variant="meta" tone={color.muted} style={{ width: 120 }}>{a.at}</Text>
              <Text variant="smallStrong" style={{ width: 120 }}>{a.actor}</Text>
              <View style={{ flex: 1, minWidth: 220 }}>
                <Text variant="small"><Text variant="smallStrong">{a.action}</Text> · {a.target}</Text>
                {a.details ? <Text variant="meta" tone={color.muted}>{a.details}</Text> : null}
              </View>
            </ListRow>
          ))}
        </ListCard>
      ) : null}
    </AdminShell>
  );
}
