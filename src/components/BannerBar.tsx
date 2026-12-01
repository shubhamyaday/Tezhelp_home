import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { Text } from './ui';
import { useBanner } from '@/data/admin';
import { color } from '@/theme/tokens';

/** Platform announcement set by admins in Controls › Announcement banner. */
export function BannerBar() {
  const text = useBanner();
  if (!text) return null;
  return (
    <SafeAreaView edges={['top']} style={{ backgroundColor: color.saffron50 }}>
      <View accessibilityRole="alert" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 10 }}>
        <Feather name="info" size={16} color={color.saffron800} />
        <Text variant="small" tone={color.saffron800} style={{ flex: 1 }}>{text}</Text>
      </View>
    </SafeAreaView>
  );
}
