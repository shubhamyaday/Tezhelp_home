import { useRef, useState } from 'react';
import { router } from 'expo-router';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { Text, Button, Row, inr } from '@/components/ui';
import { useStore } from '@/data/store';
import type { ChatMessage } from '@/data/types';
import { color, font } from '@/theme/tokens';

export default function Chat() {
  const { chat, sendMessage, requestById, approve, vendors } = useStore();
  const [draft, setDraft] = useState('');
  const scroller = useRef<ScrollViewInstance>(null);

  const send = () => {
    const text = draft.trim();
    if (!text) return;
    sendMessage(text);
    setDraft('');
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
              <Button label="Change slot" kind="secondary" size="m" style={{ flex: 1 }} onPress={() => setDraft('Can we do a different slot?')} />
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
        <View style={st.avatar}><Text style={{ fontFamily: font.display }} tone={color.teal700}>PS</Text></View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">Priya · TezHelp</Text>
          <Text variant="meta" tone={color.muted}>Your home manager · replies 8 am–9 pm</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Call Priya" style={st.round}>
          <Feather name="phone" size={18} color={color.ink} />
        </Pressable>
      </Row>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={scroller}
          onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: true })}
          contentContainerStyle={{ padding: 14, gap: 10 }}
        >
          {chat.map((m) =>
            m.doneFor ? (
              <Done key={m.id} m={m} />
            ) : (
              <View key={m.id} style={{ gap: 10, alignItems: m.from === 'family' ? 'flex-end' : 'flex-start' }}>
                <View style={m.from === 'family' ? st.me : st.them}>
                  <Text variant="small" tone={m.from === 'family' ? '#fff' : color.ink} style={{ fontSize: 14, lineHeight: 20 }}>{m.text}</Text>
                  <Text variant="meta" tone={m.from === 'family' ? '#CFE7DF' : color.muted} style={{ fontSize: 11, marginTop: 4 }}>{m.at}</Text>
                </View>
                {m.proposalFor ? <Proposal m={m} /> : null}
              </View>
            ),
          )}
        </ScrollView>
        <Row style={st.composer}>
          <TextInput
            accessibilityLabel="Message Priya"
            placeholder="Message, photo or voice note"
            placeholderTextColor={color.muted}
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={send}
            returnKeyType="send"
            style={st.input}
          />
          <Pressable accessibilityRole="button" accessibilityLabel={draft.trim() ? 'Send message' : 'Record voice note'} onPress={send} style={[st.round, { backgroundColor: color.teal700, borderWidth: 0 }]}>
            <Feather name={draft.trim() ? 'send' : 'mic'} size={18} color="#fff" />
          </Pressable>
        </Row>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  header: { backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: color.line, padding: 14 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: color.teal50, alignItems: 'center', justifyContent: 'center' },
  round: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: color.line, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  me: { maxWidth: '78%', backgroundColor: color.teal700, borderRadius: 16, borderBottomRightRadius: 4, paddingHorizontal: 12, paddingVertical: 10 },
  them: { maxWidth: '84%', backgroundColor: '#fff', borderWidth: 1, borderColor: color.line, borderRadius: 16, borderBottomLeftRadius: 4, paddingHorizontal: 12, paddingVertical: 10 },
  card: { alignSelf: 'flex-start', width: '86%', backgroundColor: '#fff', borderWidth: 1, borderColor: color.line, borderRadius: 16, padding: 12 },
  photo: { flex: 1, height: 56, borderRadius: 8, backgroundColor: color.photo, justifyContent: 'flex-end', padding: 6 },
  composer: { backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: color.line, padding: 10, gap: 8 },
  input: { flex: 1, height: 44, borderRadius: 22, borderWidth: 1, borderColor: color.lineStrong, paddingHorizontal: 16, backgroundColor: color.canvas, fontFamily: font.body, fontSize: 14, color: color.ink },
});
