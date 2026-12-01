import { Redirect, router } from 'expo-router';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { Screen, Text, Card } from '@/components/ui';
import { useStore } from '@/data/store';
import { homeRouteFor } from '@/lib/routes';
import { color } from '@/theme/tokens';

const apps = [
  { role: 'family', icon: 'home', title: 'Family app', d: 'Sign in, set up your home, chat with your manager, requests, plan' },
  { role: 'manager', icon: 'grid', title: 'Manager console', d: 'Request queue, AI triage, home profiles, audit with label capture' },
  { role: 'vendor', icon: 'tool', title: 'Vendor app', d: 'Job offers, arrive, before/after proof, payouts' },
  { role: 'admin', icon: 'shield', title: 'Admin console', d: 'Overview, users and roles, homes, requests, vendors, payments, platform controls, audit log' },
] as const;

export default function Launcher() {
  const store = useStore();

  // Live: one sign-in, then the app for your role.
  if (store.mode === 'live') {
    if (!store.ready) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={color.teal700} /></View>;
    return <Redirect href={store.signedIn ? homeRouteFor(store.role) : '/sign-in'} />;
  }

  // Demo: pick any app.
  return (
    <Screen>
      <Text variant="title">
        TezHelp<Text variant="title" tone={color.teal700}>.</Text>
      </Text>
      <View style={{ gap: 6, marginTop: 8 }}>
        <Text variant="display">Demo mode</Text>
        <Text tone={color.ink2}>No backend connected, so sample data is used. The apps share one demo state. Tip: sign in with a number ending in 0000 to try home setup.</Text>
      </View>
      {apps.map((a) => (
        <Pressable
          key={a.role}
          accessibilityRole="link"
          onPress={() => {
            if (a.role === 'family') router.push('/sign-in');
            else { store.demoEnter(a.role); router.push(homeRouteFor(a.role)); }
          }}
        >
          <Card style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
            <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: color.teal50, alignItems: 'center', justifyContent: 'center' }}>
              <Feather name={a.icon} size={20} color={color.teal700} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">{a.title}</Text>
              <Text variant="small" tone={color.muted}>{a.d}</Text>
            </View>
            <Feather name="chevron-right" size={20} color={color.muted} />
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}
