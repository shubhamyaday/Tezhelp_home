import { useState } from 'react';
import { homeRouteFor } from '@/lib/routes';
import { router } from 'expo-router';
import { TextInput, View, StyleSheet } from 'react-native';
import { Screen, Text, Button, Card, Field, Row } from '@/components/ui';
import { useStore } from '@/data/store';
import { color, font } from '@/theme/tokens';

const features = [
  { t: 'A named home manager', d: 'Message Priya for anything: repairs, bills, staff' },
  { t: 'Vetted vendors, proof of work', d: 'Before/after photos and an itemised bill' },
  { t: 'Nothing gets forgotten', d: 'Services, renewals and dues tracked for you' },
];

export default function SignIn() {
  const { sendOtp, verifyOtp, mode } = useStore();
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const phoneOk = phone.replace(/\D/g, '').length === 10;

  const getOtp = async () => {
    setError(null);
    setLoading(true);
    try {
      await sendOtp(phone);
      setStep('otp');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the code');
    } finally {
      setLoading(false);
    }
  };

  const verify = async () => {
    setError(null);
    setLoading(true);
    try {
      const role = await verifyOtp(phone, otp);
      router.replace(homeRouteFor(role));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Wrong code, try again');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <Text variant="title">
        TezHelp<Text variant="title" tone={color.teal700}>.</Text>
      </Text>
      <Card tone="dark" style={{ gap: 14, padding: 20, borderRadius: 20 }}>
        {features.map((f, i) => (
          <Row key={f.t} style={{ alignItems: 'flex-start' }}>
            <View style={st.num}>
              <Text variant="smallStrong" tone={color.mint} style={{ fontFamily: font.display }}>{i + 1}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong" tone="#fff">{f.t}</Text>
              <Text variant="small" tone={color.onDarkMuted}>{f.d}</Text>
            </View>
          </Row>
        ))}
      </Card>
      <View style={{ gap: 4 }}>
        <Text variant="display">Your home, handled.</Text>
        <Text tone={color.ink2}>One WhatsApp, one trusted home manager.</Text>
      </View>

      {step === 'phone' ? (
        <View style={{ gap: 10 }}>
          <Row style={{ gap: 8, alignItems: 'flex-end' }}>
            <View style={st.cc}><Text>+91</Text></View>
            <View style={{ flex: 1 }}>
              <Field label="Mobile number" placeholder="98765 43210" keyboardType="number-pad" maxLength={11} value={phone} onChangeText={setPhone} autoComplete="tel" />
            </View>
          </Row>
          {error ? <Text variant="meta" tone={color.saffron700}>{error}</Text> : null}
          <Button label="Get OTP" disabled={!phoneOk} loading={loading} onPress={getOtp} />
          <Text variant="meta" tone={color.muted} style={{ textAlign: 'center' }}>{mode === 'demo' ? 'Demo: any number and any 6-digit code' : "We'll also connect you on WhatsApp"}</Text>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          <Text variant="small" tone={color.ink2}>Enter the 6-digit code sent to +91 {phone}</Text>
          <TextInput
            accessibilityLabel="One-time code"
            value={otp}
            onChangeText={(v) => setOtp(v.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            placeholder="••••••"
            placeholderTextColor={color.muted}
            style={st.otp}
          />
          <Button label="Verify and continue" disabled={otp.length !== 6} loading={loading} onPress={verify} />
          {error ? <Text variant="meta" tone={color.saffron700}>{error}</Text> : null}
          <Button label="Change number" kind="secondary" size="m" onPress={() => { setOtp(''); setStep('phone'); }} />
        </View>
      )}
    </Screen>
  );
}

const st = StyleSheet.create({
  num: { width: 28, height: 28, borderRadius: 8, backgroundColor: color.darkRaised, alignItems: 'center', justifyContent: 'center' },
  cc: { height: 52, paddingHorizontal: 14, borderWidth: 1, borderColor: color.lineStrong, borderRadius: 12, backgroundColor: '#fff', justifyContent: 'center' },
  otp: { height: 56, borderWidth: 1, borderColor: color.lineStrong, borderRadius: 12, backgroundColor: '#fff', textAlign: 'center', fontSize: 24, letterSpacing: 12, fontFamily: font.display, color: color.ink },
});
