import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from '@expo-google-fonts/inter';
import { SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { StoreProvider } from '@/data/store';
import { BannerBar } from '@/components/BannerBar';
import { color } from '@/theme/tokens';

export default function RootLayout() {
  const [loaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
  });

  if (!loaded) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: color.canvas }}>
        <ActivityIndicator color={color.teal700} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <KeyboardProvider>
      <StoreProvider>
        <StatusBar style="dark" />
        <View style={{ flex: 1 }}>
          <BannerBar />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.canvas } }} />
        </View>
      </StoreProvider>
      </KeyboardProvider>
    </SafeAreaProvider>
  );
}
