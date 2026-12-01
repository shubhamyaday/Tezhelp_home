import { Stack } from 'expo-router';
import { color } from '@/theme/tokens';

export default function FamilyLayout() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.canvas } }} />;
}
