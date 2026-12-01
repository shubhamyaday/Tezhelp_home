import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text as RNText,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { color, radius, space, touch, type as typeScale, type TypeVariant } from '@/theme/tokens';
import type { RequestStatus } from '@/data/types';

export function Text({
  variant = 'body',
  tone,
  style,
  ...rest
}: TextProps & { variant?: TypeVariant; tone?: string }) {
  return <RNText {...rest} style={[typeScale[variant] as TextStyle, { color: tone ?? color.ink }, style]} />;
}

export function Screen({
  children,
  scroll = true,
  edges = ['top'],
  footer,
  contentStyle,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  edges?: Edge[];
  footer?: React.ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  return (
    <SafeAreaView edges={edges} style={s.screen}>
      {scroll ? (
        <ScrollView contentContainerStyle={[s.content, contentStyle]} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[s.content, { flex: 1 }, contentStyle]}>{children}</View>
      )}
      {footer}
    </SafeAreaView>
  );
}

type ButtonKind = 'primary' | 'secondary' | 'tonal' | 'dark';
const btnColors: Record<ButtonKind, { bg: string; fg: string; border?: string }> = {
  primary: { bg: color.teal700, fg: '#fff' },
  secondary: { bg: color.surface, fg: color.ink, border: color.lineStrong },
  tonal: { bg: color.teal50, fg: color.teal900 },
  dark: { bg: color.ink, fg: '#fff' },
};

export function Button({
  label,
  kind = 'primary',
  loading,
  disabled,
  style,
  size = 'l',
  ...rest
}: PressableProps & {
  label: string;
  kind?: ButtonKind;
  loading?: boolean;
  size?: 'm' | 'l';
  style?: StyleProp<ViewStyle>;
}) {
  const c = btnColors[kind];
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      style={({ pressed }) => [
        s.btn,
        { height: size === 'l' ? 52 : touch, backgroundColor: off ? color.stone : c.bg },
        c.border ? { borderWidth: 1, borderColor: c.border } : null,
        pressed && !off ? { opacity: 0.85 } : null,
        style,
      ]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={c.fg} />
      ) : (
        <Text variant={size === 'l' ? 'bodyStrong' : 'smallStrong'} tone={off ? color.disabledText : c.fg} style={size === 'l' ? { fontSize: 16 } : { fontSize: 14 }}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

export function Card({ children, style, tone }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; tone?: 'default' | 'dark' | 'teal' | 'warn' }) {
  const t =
    tone === 'dark'
      ? { backgroundColor: color.ink, borderColor: color.ink }
      : tone === 'teal'
        ? { backgroundColor: color.teal50, borderColor: color.tealLine }
        : tone === 'warn'
          ? { backgroundColor: color.surface, borderColor: color.saffron600, borderWidth: 2 }
          : null;
  return <View style={[s.card, t, style]}>{children}</View>;
}

export function SectionLabel({ children, tone }: { children: React.ReactNode; tone?: string }) {
  return (
    <Text variant="label" tone={tone ?? color.muted} style={{ marginBottom: space.s }}>
      {children}
    </Text>
  );
}

const statusStyle: Record<RequestStatus, { label: string; bg: string; fg: string }> = {
  new: { label: 'New', bg: color.saffron50, fg: color.saffron800 },
  awaiting_approval: { label: 'Awaiting you', bg: color.saffron50, fg: color.saffron800 },
  vendor_booked: { label: 'Vendor booked', bg: color.teal50, fg: color.teal900 },
  in_progress: { label: 'In progress', bg: color.blue50, fg: color.blue800 },
  completed: { label: 'Completed', bg: color.ink, fg: '#fff' },
};

export function StatusPill({ status, managerView }: { status: RequestStatus; managerView?: boolean }) {
  const st = statusStyle[status];
  const label = managerView && status === 'awaiting_approval' ? 'Awaiting approval' : st.label;
  return <Pill label={label} bg={st.bg} fg={st.fg} />;
}

export function Pill({ label, bg, fg }: { label: string; bg: string; fg: string }) {
  return (
    <View style={[s.pill, { backgroundColor: bg }]}>
      <Text variant="meta" tone={fg} style={{ fontFamily: typeScale.smallStrong.fontFamily }}>
        {label}
      </Text>
    </View>
  );
}

export function Field({ label, error, ...rest }: TextInputProps & { label?: string; error?: string }) {
  const [focused, setFocused] = React.useState(false);
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text variant="small" tone={color.ink2}>{label}</Text> : null}
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={color.muted}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[s.input, focused && { borderColor: color.teal700, borderWidth: 2, paddingHorizontal: 13 }, error ? { borderColor: color.saffron700 } : null]}
        {...rest}
      />
      {error ? <Text variant="meta" tone={color.saffron700}>{error}</Text> : null}
    </View>
  );
}

export function Row({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space.m }, style]}>{children}</View>;
}

export function Divider() {
  return <View style={{ height: 1, backgroundColor: color.lineSoft }} />;
}

export const inr = (n: number) => `${n < 0 ? '−' : ''}₹${Math.abs(n).toLocaleString('en-IN')}`;

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.canvas },
  content: { padding: space.l, paddingTop: space.xl, gap: space.l },
  btn: { borderRadius: radius.m, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.l },
  card: { backgroundColor: color.surface, borderColor: color.line, borderWidth: 1, borderRadius: 14, padding: 14 },
  pill: { borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 3, alignSelf: 'flex-start' },
  input: {
    height: 52,
    borderWidth: 1,
    borderColor: color.lineStrong,
    borderRadius: radius.m,
    paddingHorizontal: 14,
    backgroundColor: color.surface,
    fontFamily: typeScale.body.fontFamily,
    fontSize: 15,
    color: color.ink,
  },
});
