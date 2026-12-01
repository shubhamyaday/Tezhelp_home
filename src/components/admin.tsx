import React from 'react';
import { Link } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, TextInput, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { Text, Card, Row, Button } from './ui';
import { useStore } from '@/data/store';
import { color, font, radius } from '@/theme/tokens';

/** Building blocks for the admin console. Same tokens as the other apps. */

export type AdminSection = 'overview' | 'users' | 'homes' | 'requests' | 'vendors' | 'payments' | 'plans' | 'settings' | 'audit';

const NAV: { key: AdminSection; href: string; label: string; icon: React.ComponentProps<typeof Feather>['name'] }[] = [
  { key: 'overview', href: '/admin', label: 'Overview', icon: 'activity' },
  { key: 'users', href: '/admin/users', label: 'Users & roles', icon: 'users' },
  { key: 'homes', href: '/admin/homes', label: 'Homes & societies', icon: 'home' },
  { key: 'requests', href: '/admin/requests', label: 'Requests', icon: 'inbox' },
  { key: 'vendors', href: '/admin/vendors', label: 'Vendors', icon: 'tool' },
  { key: 'payments', href: '/admin/payments', label: 'Payments', icon: 'credit-card' },
  { key: 'plans', href: '/admin/plans', label: 'Plans & launch area', icon: 'tag' },
  { key: 'settings', href: '/admin/settings', label: 'Controls', icon: 'sliders' },
  { key: 'audit', href: '/admin/audit', label: 'Audit log', icon: 'file-text' },
];

export function AdminShell({ active, title, subtitle, actions, children }: {
  active: AdminSection; title: string; subtitle?: string; actions?: React.ReactNode; children: React.ReactNode;
}) {
  const { width } = useWindowDimensions();
  const wide = width >= 960;
  const { mode, signOut } = useStore();
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: color.canvas, flexDirection: wide ? 'row' : 'column' }}>
      <View style={wide ? { width: 240, backgroundColor: color.ink, padding: 18, gap: 2 } : { backgroundColor: color.ink, paddingVertical: 8 }}>
        <Row style={{ paddingHorizontal: 12, paddingBottom: wide ? 6 : 4, gap: 8 }}>
          <Text style={{ fontFamily: font.display, fontSize: 20 }} tone="#fff">TezHelp<Text style={{ fontFamily: font.display, fontSize: 20 }} tone={color.mint}>.</Text></Text>
          <View style={{ backgroundColor: color.darkRaised, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }}>
            <Text variant="label" tone={color.mint} style={{ fontSize: 10 }}>Admin</Text>
          </View>
        </Row>
        {wide ? <Text variant="meta" tone={color.onDarkMuted} style={{ paddingHorizontal: 12, paddingBottom: 14 }}>{mode === 'demo' ? 'Demo data' : 'Live'}</Text> : null}
        <ScrollView horizontal={!wide} showsHorizontalScrollIndicator={false} contentContainerStyle={wide ? { gap: 2 } : { gap: 4, paddingHorizontal: 8 }}>
          {NAV.map((n) => {
            const on = n.key === active;
            return (
              <Link key={n.key} href={n.href} asChild>
                <Pressable accessibilityRole="link" accessibilityState={{ selected: on }}
                  style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, borderRadius: 10, backgroundColor: on ? color.darkRaised : 'transparent' }}>
                  <Feather name={n.icon} size={16} color={on ? color.mint : '#B9BDC4'} />
                  <Text variant="small" tone={on ? '#fff' : '#D8DADF'} style={{ fontSize: 14, fontFamily: on ? font.bodySemi : font.body }}>{n.label}</Text>
                </Pressable>
              </Link>
            );
          })}
        </ScrollView>
        {wide && mode === 'live' ? (
          <Pressable accessibilityRole="button" onPress={signOut} style={{ marginTop: 'auto', minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 }}>
            <Text variant="small" tone={color.onDarkMuted}>Sign out</Text>
          </Pressable>
        ) : null}
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: wide ? 28 : 16, gap: 18, maxWidth: 1240, width: '100%' }}>
        <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <View style={{ flexShrink: 1 }}>
            <Text style={{ fontFamily: font.display, fontSize: 28, lineHeight: 34 }}>{title}</Text>
            {subtitle ? <Text variant="small" tone={color.muted}>{subtitle}</Text> : null}
          </View>
          {actions ? <Row style={{ gap: 8, flexWrap: 'wrap' }}>{actions}</Row> : null}
        </Row>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function Kpi({ label, value, tone, hint }: { label: string; value: string; tone?: string; hint?: string }) {
  return (
    <Card style={{ flexBasis: 170, flexGrow: 1, gap: 2 }}>
      <Text variant="meta" tone={color.muted}>{label}</Text>
      <Text style={{ fontFamily: font.display, fontSize: 24, lineHeight: 30 }} tone={tone ?? color.ink}>{value}</Text>
      {hint ? <Text variant="meta" tone={color.muted}>{hint}</Text> : null}
    </Card>
  );
}

export function Chips<T extends string>({ options, value, onChange, label }: {
  options: { value: T; label: string }[]; value: T | null; onChange: (v: T) => void; label?: string;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => onChange(o.value)}
            style={{ minHeight: 36, paddingHorizontal: 12, borderRadius: radius.pill, justifyContent: 'center', borderWidth: on ? 2 : 1, borderColor: on ? color.teal700 : color.lineStrong, backgroundColor: on ? color.teal50 : '#fff' }}>
            <Text variant="meta" tone={on ? color.teal900 : color.ink} style={{ fontFamily: font.bodySemi }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Toggle({ value, onChange, label, disabled }: { value: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value, disabled }} disabled={disabled}
      onPress={() => onChange(!value)} style={{ width: 52, height: 32, borderRadius: 16, padding: 3, backgroundColor: value ? color.teal700 : '#C9C6BC', justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}>
      <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: '#fff', alignSelf: value ? 'flex-end' : 'flex-start' }} />
    </Pressable>
  );
}

export function Input({ label, style, ...rest }: React.ComponentProps<typeof TextInput> & { label: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ gap: 4, flexBasis: 160, flexGrow: 1 }, style]}>
      <Text variant="meta" tone={color.ink2}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={color.muted}
        style={{ height: rest.multiline ? 132 : 44, paddingTop: rest.multiline ? 10 : 0, textAlignVertical: rest.multiline ? 'top' : 'center', borderWidth: 1, borderColor: color.lineStrong, borderRadius: 10, paddingHorizontal: 12, backgroundColor: '#fff', fontFamily: font.body, fontSize: 14, lineHeight: rest.multiline ? 20 : undefined, color: color.ink }}
        {...rest} />
    </View>
  );
}

/** Search field. In a row, pass `grow` so it fills the free width; in a column it keeps its 44 px height. */
export function Search({ value, onChange, placeholder, grow }: { value: string; onChange: (v: string) => void; placeholder: string; grow?: boolean }) {
  return (
    <Row style={[{ height: 44, borderWidth: 1, borderColor: color.lineStrong, borderRadius: 10, paddingHorizontal: 12, backgroundColor: '#fff', gap: 8 }, grow ? { flexBasis: 260, flexGrow: 1 } : null]}>
      <Feather name="search" size={16} color={color.muted} />
      <TextInput accessibilityLabel={placeholder} placeholder={placeholder} placeholderTextColor={color.muted} value={value} onChangeText={onChange}
        style={{ flex: 1, height: 42, fontFamily: font.body, fontSize: 14, color: color.ink }} />
    </Row>
  );
}

/** A list card with header columns on wide screens; rows wrap on phones. */
export function ListCard({ title, count, children, empty }: { title: string; count?: number; children: React.ReactNode; empty?: string }) {
  const hasRows = React.Children.toArray(children).length > 0;
  return (
    <Card style={{ paddingHorizontal: 0, paddingVertical: 0, overflow: 'hidden' }}>
      <Row style={{ paddingHorizontal: 14, paddingVertical: 12, justifyContent: 'space-between' }}>
        <Text variant="label" tone={color.muted}>{title}{count !== undefined ? ` · ${count}` : ''}</Text>
      </Row>
      {hasRows ? children : <Text variant="small" tone={color.muted} style={{ paddingHorizontal: 14, paddingBottom: 14 }}>{empty ?? 'Nothing here.'}</Text>}
    </Card>
  );
}

const rowStyle: ViewStyle = { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, minHeight: 52 };

export function ListRow({ children, onPress, selected, expanded }: { children: React.ReactNode; onPress?: () => void; selected?: boolean; expanded?: React.ReactNode }) {
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: color.lineSoft, backgroundColor: selected ? '#F3F9F6' : '#fff' }}>
      {onPress ? (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: !!selected }} onPress={onPress} style={rowStyle}>
          {children}
        </Pressable>
      ) : (
        <View style={rowStyle}>{children}</View>
      )}
      {selected && expanded ? <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 12 }}>{expanded}</View> : null}
    </View>
  );
}

export function Status({ error, notice }: { error?: string | null; notice?: string | null }) {
  if (!error && !notice) return null;
  return (
    <View accessibilityLiveRegion="polite" style={{ borderRadius: 10, padding: 12, backgroundColor: error ? color.saffron50 : color.teal50 }}>
      <Text variant="small" tone={error ? color.saffron800 : color.teal900}>{error ?? notice}</Text>
    </View>
  );
}

export function Loading({ loading, error, onRetry }: { loading: boolean; error: string | null; onRetry: () => void }) {
  if (error) return <Card tone="warn" style={{ gap: 8 }}><Text variant="small">{error}</Text><Button label="Retry" kind="secondary" size="m" onPress={onRetry} /></Card>;
  if (loading) return <ActivityIndicator color={color.teal700} style={{ padding: 24 }} />;
  return null;
}

export const ROLE_OPTIONS = [
  { value: 'family', label: 'Family' }, { value: 'manager', label: 'Manager' }, { value: 'vendor', label: 'Vendor' }, { value: 'admin', label: 'Admin' },
] as const;

export const inrShort = (n: number) => (Math.abs(n) >= 100000 ? `₹${(n / 100000).toFixed(1)}L` : `₹${n.toLocaleString('en-IN')}`);
