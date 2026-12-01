import { useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import { Keyboard, Linking, Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { Text, Button, Row, inr } from '@/components/ui';
import { useStore } from '@/data/store';
import type { ChatMessage } from '@/data/types';
import { color, font } from '@/theme/tokens';
import { Bubble, Composer } from '@/components/chat';

export default function Chat() {
  const { chat, sendMessage, sendMedia, requestById, approve, vendors, contact } = useStore();
  const [prefill, setPrefill] = useState<string | undefined>();
  const [callNote, setCallNote] = useState<string | null>(null);
  const scroller = useRef<ScrollViewInstance>(null);
  // like WhatsApp: when the keyboard opens, keep the latest messages in view above it
  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidShow', () => setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 50));
    return () => sub.remove();
  }, []);
  const name = contact?.name ?? 'Your home manager';
  const first = name.split(' ')[0];
  const initials = name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();

  const call = async () => {
    if (!contact?.phone) { setCallNote('Calling will be available once your home manager is assigned. Message us here meanwhile.'); return; }
    const url = `tel:+${contact.phone.replace(/\D/g, '')}`;
    try { await Linking.openURL(url); } catch { setCallNote(`Call ${first} on +${contact.phone}`); }
  };

  const Proposal = ({ m }: { m: ChatMessage }) => {
    const r = m.proposalFor ? requestById(m.proposalFor) : undefined;
    if (!r) return null;
    const v = vendors.find((x) => x.id === r.vendorId);
    const pending = r.status === 'awaiting_approval';
    return (
      <View style={[st.card, { padding: 0, overflow: 'hidden' }]}>
        <View style={{ backgroundColor: color.teal50, paddingHorizontal: 12, paddingVertical: 8 }}>
          <Text variant="label" tone={color.teal700}>Proposed fix</Text>
        </View>
        <View style={{ padding: 12, gap: 2 }}>
          <Text variant="bodyStrong" style={{ fontSize: 14 }}>{r.title}</Text>
          {v ? <Text variant="small" tone={color.ink2}>{v.name} · {v.jobsInSociety} jobs in your society</Text> : null}
          <Text variant="small" tone={color.ink2}>{r.slot} · est. {inr(r.estimate ?? 0)}</Text>
        </View>
        <Row style={{ paddingHorizontal: 12, paddingBottom: 12, gap: 8 }}>
          {pending ? (
            <>
              <Button label="Approve" size="m" style={{ flex: 1 }} onPress={() => approve(r.id)} />
              <Button label="Change slot" kind="secondary" size="m" style={{ flex: 1 }} onPress={() => setPrefill('Can we do a different slot?')} />
            </>
          ) : (
            <Text variant="smallStrong" tone={color.teal700}>Approved ✓</Text>
          )}
        </Row>
      </View>
    );
  };

  const Done = ({ m }: { m: ChatMessage }) => (
    <View style={[st.card, { gap: 8 }]}>
      <Row style={{ gap: 6 }}>
        <Feather name="check" size={18} color={color.teal700} />
        <Text variant="bodyStrong" style={{ fontSize: 14 }}>Done · {m.at}</Text>
      </Row>
      <Row style={{ gap: 6 }}>
        {['Before photo', 'After photo'].map((p) => (
          <View key={p} style={st.photo}><Text variant="meta" tone={color.ink2}>{p}</Text></View>
        ))}
      </Row>
      <Text variant="small" tone={color.ink2}>{m.text}</Text>
      <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/family/request/[id]', params: { id: m.doneFor! } })}>
        <Text variant="smallStrong" tone={color.teal700}>View bill and details →</Text>
      </Pressable>
    </View>
  );

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: color.canvas }}>
      <Row style={st.header}>
        <View style={st.avatar}><Text style={{ fontFamily: font.display }} tone={color.teal700}>{initials}</Text></View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">{first} · TezHelp</Text>
          <Text variant="meta" tone={color.muted}>Your home manager · replies 8 am–9 pm</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={`Call ${first}`} onPress={call} style={st.round}>
          <Feather name="phone" size={18} color={color.ink} />
        </Pressable>
      </Row>
      {callNote ? (
        <Pressable accessibilityRole="button" onPress={() => setCallNote(null)} style={{ backgroundColor: color.teal50, padding: 10, paddingHorizontal: 14 }}>
          <Text variant="small" tone={color.teal900}>{callNote}</Text>
        </Pressable>
      ) : null}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          ref={scroller}
          onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: true })}
          contentContainerStyle={{ padding: 14, gap: 10 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          {chat.map((m) =>
            m.doneFor ? (
              <Done key={m.id} m={m} />
            ) : (
              <View key={m.id} style={{ gap: 10, alignItems: m.from === 'family' ? 'flex-end' : 'flex-start' }}>
                <Bubble m={m} mine={m.from === 'family'} onRetry={m.failed && !m.media ? () => sendMessage(m.text).catch(() => {}) : undefined} />
                {m.proposalFor ? <Proposal m={m} /> : null}
              </View>
            ),
          )}
        </ScrollView>
        <Composer placeholder={`Message ${first}`} prefill={prefill} onText={sendMessage} onMedia={sendMedia} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  header: { backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: color.line, padding: 14 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: color.teal50, alignItems: 'center', justifyContent: 'center' },
  round: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: color.line, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  card: { alignSelf: 'flex-start', width: '86%', backgroundColor: '#fff', borderWidth: 1, borderColor: color.line, borderRadius: 16, padding: 12 },
  photo: { flex: 1, height: 56, borderRadius: 8, backgroundColor: color.photo, justifyContent: 'flex-end', padding: 6 },
});
