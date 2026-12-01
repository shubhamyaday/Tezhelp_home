import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/tabs';
import { Feather } from '@expo/vector-icons';
import { useStore } from '@/data/store';
import { color, font } from '@/theme/tokens';

export default function FamilyTabs() {
  const { signedIn, homeId, ready } = useStore();
  if (!ready) return null;
  if (!signedIn) return <Redirect href="/sign-in" />;
  if (!homeId) return <Redirect href="/family/setup" />;

  const icon = (name: React.ComponentProps<typeof Feather>['name']) =>
    function TabIcon({ color: c }: { color: unknown }) {
      return <Feather name={name} size={22} color={typeof c === 'string' ? c : color.muted} />;
    };

  return (
    <Tabs
      screenOptions={{
        tabBarHideOnKeyboard: true,
        headerShown: false,
        tabBarActiveTintColor: color.teal700,
        tabBarInactiveTintColor: color.muted,
        tabBarLabelStyle: { fontFamily: font.bodyMedium, fontSize: 11 },
        tabBarStyle: { backgroundColor: '#fff', borderTopColor: color.line },
        sceneStyle: { backgroundColor: color.canvas },
      }}
    >
      <Tabs.Screen name="home" options={{ title: 'Home', tabBarIcon: icon('home') }} />
      <Tabs.Screen name="requests" options={{ title: 'Requests', tabBarIcon: icon('list') }} />
      <Tabs.Screen name="chat" options={{ title: 'Chat', tabBarIcon: icon('message-square') }} />
      <Tabs.Screen name="account" options={{ title: 'Account', tabBarIcon: icon('user') }} />
    </Tabs>
  );
}
