import React from 'react';
import { Link } from 'expo-router';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text } from './ui';
import { useStore } from '@/data/store';
import { color, font } from '@/theme/tokens';


/** Sidebar on wide screens, top bar on phones. */
export function ManagerShell({ active, children }: { active: 'queue' | 'homes'; children: React.ReactNode }) {
  const { width } = useWindowDimensions();
  const { homes } = useStore();
  const NAV = [
    { href: '/manager', label: 'Queue', key: 'queue' },
    { href: '/manager/homes', label: `Homes (${homes.length})`, key: 'homes' },
  ] as const;
  const wide = width >= 900;

  const links = NAV.map((n) => {
    const on = n.key === active;
    return (
      <Link key={n.key} href={n.href} asChild>
        <Pressable accessibilityRole="link" style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 10, backgroundColor: on ? color.darkRaised : 'transparent' }}>
          <Text variant="small" tone={on ? '#fff' : '#D8DADF'} style={{ fontSize: 14, fontFamily: on ? font.bodySemi : font.body }}>{n.label}</Text>
        </Pressable>
      </Link>
    );
  });

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: color.canvas, flexDirection: wide ? 'row' : 'column' }}>
      <View style={wide ? { width: 232, backgroundColor: color.ink, padding: 18, gap: 4 } : { backgroundColor: color.ink, paddingHorizontal: 12, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Text style={{ fontFamily: font.display, fontSize: 20, paddingHorizontal: 12, paddingBottom: wide ? 14 : 0 }} tone="#fff">
          TezHelp<Text style={{ fontFamily: font.display, fontSize: 20 }} tone={color.mint}>.</Text>
        </Text>
        {links}
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: wide ? 28 : 16, gap: 18 }}>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}
