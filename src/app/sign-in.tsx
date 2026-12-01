import { useState } from 'react';
import { homeRouteFor } from '@/lib/routes';
import { router } from 'expo-router';
import { TextInput, View, StyleSheet } from 'react-native';
import { Screen, Text, Button, Card, Field, Row } from '@/components/ui';
import { useStore } from '@/data/store';
import { color, font } from '@/theme/tokens';

const features = [
  { t: 'A named home manager', d: 'Message your manager for anything: repairs, bills, staff' },
  { t: 'Vetted vendors, proof of work', d: 'Before/after photos and an itemised bill' },
  { t: 'Nothing gets forgotten', d: 'Services, renewals and dues tracked for you' },
];

export default function SignIn() {
  const { pinStatus, pinSignIn, pinSignUp, mode } = useStore();
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<'phone' | 'pin' | 'create'>('phone');
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const phoneOk = phone.replace(/\D/g, '').length === 10;
  const only6 = (v: string) => v.replace(/\D/g, '').slice(0, 6);

  const run = async (fn: () => Promise<void>, fallback: string) => {
    setError(null);
    setLoading(true);
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : fallback); } finally { setLoading(false); }
  };

  const next = () => run(async () => {
    const s = await pinStatus(phone);
    setPin(''); setPin2('');
    setStep(s.has_pin ? 'pin' : 'create');
  }, 'Could not check this number');

  const signIn = () => run(async () => {
    const role = await pinSignIn(phone, pin);
    router.replace(homeRouteFor(role));
  }, 'Wrong PIN, try again');

  const create = () => run(async () => {
    if (pin !== pin2) throw new Error('The two PINs do not match');
    const role = await pinSignUp(phone, pin, name.trim());
    router.replace(homeRouteFor(role));
  }, 'Could not create your account');

  const back = () => { setPin(''); setPin2(''); setError(null); setStep('phone'); };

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
          <Button label="Continue" disabled={!phoneOk} loading={loading} onPress={next} />
          <Text variant="meta" tone={color.muted} style={{ textAlign: 'center' }}>{mode === 'demo' ? 'Demo: any number; PIN 000000 shows a wrong-PIN error' : 'Sign in with your 6-digit PIN'}</Text>
        </View>
      ) : step === 'pin' ? (
        <View style={{ gap: 10 }}>
          <Text variant="small" tone={color.ink2}>Enter your 6-digit PIN for +91 {phone}</Text>
          <PinBox label="PIN" value={pin} onChange={(v) => setPin(only6(v))} />
          {error ? <Text variant="meta" tone={color.saffron700}>{error}</Text> : null}
          <Button label="Sign in" disabled={pin.length !== 6} loading={loading} onPress={signIn} />
          <Text variant="meta" tone={color.muted} style={{ textAlign: 'center' }}>Forgot your PIN? Ask your home manager or TezHelp support to reset it.</Text>
          <Button label="Change number" kind="secondary" size="m" onPress={back} />
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          <Text variant="bodyStrong">Create your account</Text>
          <Text variant="small" tone={color.ink2}>New here? Set a 6-digit PIN for +91 {phone}. You'll use it every time you sign in.</Text>
          <Field label="Your name" placeholder="e.g. Ananya Iyer" value={name} onChangeText={setName} autoComplete="name" />
          <PinBox label="Choose a PIN" value={pin} onChange={(v) => setPin(only6(v))} />
          <PinBox label="Repeat the PIN" value={pin2} onChange={(v) => setPin2(only6(v))} />
          {pin2.length === 6 && pin !== pin2 ? <Text variant="meta" tone={color.saffron700}>The two PINs do not match</Text> : null}
          {error ? <Text variant="meta" tone={color.saffron700}>{error}</Text> : null}
          <Button label="Create account" disabled={!name.trim() || pin.length !== 6 || pin !== pin2} loading={loading} onPress={create} />
          <Button label="Change number" kind="secondary" size="m" onPress={back} />
        </View>
      )}
    </Screen>
  );
}

function PinBox({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <View style={{ gap: 6 }}>
      <Text variant="meta" tone={color.ink2}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        keyboardType="number-pad"
        secureTextEntry
        maxLength={6}
        placeholder="••••••"
        placeholderTextColor={color.muted}
        style={st.otp}
      />
    </View>
  );
}

const st = StyleSheet.create({
  num: { width: 28, height: 28, borderRadius: 8, backgroundColor: color.darkRaised, alignItems: 'center', justifyContent: 'center' },
  cc: { height: 52, paddingHorizontal: 14, borderWidth: 1, borderColor: color.lineStrong, borderRadius: 12, backgroundColor: '#fff', justifyContent: 'center' },
  otp: { height: 56, borderWidth: 1, borderColor: color.lineStrong, borderRadius: 12, backgroundColor: '#fff', textAlign: 'center', fontSize: 24, letterSpacing: 12, fontFamily: font.display, color: color.ink },
});
