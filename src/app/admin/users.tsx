import { useState } from 'react';
import { View } from 'react-native';
import { AdminShell, Chips, Input, ListCard, ListRow, Loading, ROLE_OPTIONS, Search, Status } from '@/components/admin';
import { Button, Card, Pill, Row, Text } from '@/components/ui';
import { adminApi, useAction, useLoad } from '@/data/admin';
import type { Role } from '@/data/types';
import { color } from '@/theme/tokens';

const ROLE_TONE: Record<Role, [string, string]> = {
  family: [color.stone, color.ink2], manager: [color.teal50, color.teal900], vendor: [color.blue50, color.blue800], admin: [color.ink, '#fff'],
};

export default function Users() {
  const [q, setQ] = useState('');
  const [role, setRole] = useState<Role | 'all'>('all');
  const { data, loading, error, reload } = useLoad(() => adminApi.users(q, role), [q, role]);
  const act = useAction();
  const [open, setOpen] = useState<string | null>(null);
  const [rename, setRename] = useState('');
  const [reason, setReason] = useState('');
  const [newPin, setNewPin] = useState('');
  const blank = { show: false, phone: '', name: '', role: 'manager' as Role, pin: '' };
  const [invite, setInvite] = useState<{ show: boolean; phone: string; name: string; role: Role; pin: string }>(blank);
  const digits6 = (v: string) => v.replace(/\D/g, '').slice(0, 6);
  const randomPin = () => { let p = ''; do { p = String(Math.floor(100000 + Math.random() * 900000)); } while (/^(\d)\1{5}$/.test(p) || p === '123456'); return p; };

  const doAct = async (key: string, fn: () => Promise<unknown>, done: string) => { if (await act.run(key, fn, done)) reload(); };

  return (
    <AdminShell active="users" title="Users & roles" subtitle="Everyone who can sign in: families, managers, vendors and admins"
      actions={<Button label="+ Add user" size="m" onPress={() => setInvite({ ...blank, show: !invite.show, pin: randomPin() })} />}>
      {invite.show ? (
        <Card style={{ gap: 12 }}>
          <Text variant="bodyStrong">Add a user</Text>
          <Text variant="small" tone={color.ink2}>Creates their login now. Share the number and starting PIN with them privately; they sign in with these and can change the PIN from their account.</Text>
          <Row style={{ flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
            <Input label="Full name" value={invite.name} onChangeText={(name) => setInvite({ ...invite, name })} />
            <Input label="Mobile number" keyboardType="phone-pad" placeholder="98765 43210" value={invite.phone} onChangeText={(phone) => setInvite({ ...invite, phone })} />
            <Input label="Starting PIN (6 digits)" keyboardType="number-pad" value={invite.pin} onChangeText={(pin) => setInvite({ ...invite, pin: digits6(pin) })} />
          </Row>
          <Chips label="Role" options={[...ROLE_OPTIONS]} value={invite.role} onChange={(r) => setInvite({ ...invite, role: r as Role })} />
          <Row style={{ gap: 8 }}>
            <Button label="Create login" size="m" disabled={!invite.name.trim() || invite.phone.replace(/\D/g, '').length < 10 || invite.pin.length !== 6} loading={act.busy === 'invite'}
              onPress={() => doAct('invite', async () => { await adminApi.invite(invite.phone, invite.name.trim(), invite.role, invite.pin); setInvite(blank); },
                `${invite.name} added as ${invite.role}. Login: ${invite.phone.replace(/\D/g, '')} · PIN ${invite.pin}. Share it privately.`)} />
            <Button label="Cancel" kind="secondary" size="m" onPress={() => setInvite({ ...invite, show: false })} />
          </Row>
        </Card>
      ) : null}

      <Row style={{ flexWrap: 'wrap', gap: 10 }}>
        <Search grow value={q} onChange={setQ} placeholder="Search name or phone" />
        <Chips label="Filter by role" options={[{ value: 'all', label: 'All' }, ...ROLE_OPTIONS]} value={role} onChange={(r) => setRole(r as Role | 'all')} />
      </Row>
      <Status error={act.error} notice={act.notice} />
      <Loading loading={loading && !data} error={error} onRetry={reload} />

      {data ? (
        <ListCard title="Users" count={data.length} empty="No one matches.">
          {data.map((u) => (
            <ListRow key={u.id} selected={open === u.id} onPress={() => { setOpen(open === u.id ? null : u.id); setRename(u.name); setReason(''); setNewPin(randomPin()); }}
              expanded={
                <>
                  <View style={{ gap: 6 }}>
                    <Text variant="meta" tone={color.ink2}>Role</Text>
                    <Chips label="Change role" options={[...ROLE_OPTIONS]} value={u.role}
                      onChange={(r) => r !== u.role && doAct(`role-${u.id}`, () => adminApi.setRole(u.id, r as Role), `${u.name} is now ${r}.`)} />
                  </View>
                  <Row style={{ flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
                    <Input label="Name" value={rename} onChangeText={setRename} />
                    <Button label="Save name" kind="secondary" size="m" disabled={!rename.trim() || rename === u.name} loading={act.busy === `name-${u.id}`}
                      onPress={() => doAct(`name-${u.id}`, () => adminApi.renameUser(u.id, rename.trim()), 'Name updated.')} />
                  </Row>
                  <Row style={{ flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
                    <Input label="New PIN (forgot PIN)" keyboardType="number-pad" value={newPin} onChangeText={(v) => setNewPin(digits6(v))} />
                    <Button label="Reset PIN" kind="secondary" size="m" disabled={newPin.length !== 6} loading={act.busy === `pin-${u.id}`}
                      onPress={() => doAct(`pin-${u.id}`, () => adminApi.resetPin(u.id, newPin), `New PIN for ${u.name}: ${newPin}. Share it privately.`)} />
                  </Row>
                  <Row style={{ flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
                    {!u.suspended ? <Input label="Reason (for the audit log)" placeholder="e.g. repeated no-shows" value={reason} onChangeText={setReason} /> : null}
                    <Button label={u.suspended ? 'Restore access' : 'Suspend account'} kind={u.suspended ? 'primary' : 'dark'} size="m" loading={act.busy === `susp-${u.id}`}
                      onPress={() => doAct(`susp-${u.id}`, () => adminApi.setSuspended(u.id, !u.suspended, reason), u.suspended ? `${u.name} can sign in again.` : `${u.name} is suspended and signed out everywhere.`)} />
                  </Row>
                </>
              }>
              <View style={{ flex: 2, minWidth: 180 }}>
                <Text variant="smallStrong" style={{ fontSize: 14 }}>{u.name}</Text>
                <Text variant="meta" tone={color.muted}>+{u.phone} · joined {u.createdAt}</Text>
              </View>
              <Text variant="meta" tone={color.ink2} style={{ flex: 1, minWidth: 90 }}>{u.homes.join(', ') || '—'}</Text>
              <Pill label={u.role} bg={ROLE_TONE[u.role][0]} fg={ROLE_TONE[u.role][1]} />
              {u.suspended ? <Pill label="Suspended" bg={color.saffron50} fg={color.saffron800} /> : null}
            </ListRow>
          ))}
        </ListCard>
      ) : null}
    </AdminShell>
  );
}
