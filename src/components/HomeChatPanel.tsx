import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, View, type ScrollViewInstance } from 'react-native';
import { Card, SectionLabel, Text } from '@/components/ui';
import { Bubble, Composer } from '@/components/chat';
import { useStore } from '@/data/store';
import type { ChatMessage, OutgoingMedia } from '@/data/types';
import { color } from '@/theme/tokens';

/** Manager view of one home's chat: read text, photos and voice notes; reply with any of them. */
export function HomeChatPanel({ homeId, familyName }: { homeId: string; familyName: string }) {
  const { homeChat, sendToHome, chatTick } = useStore();
  const [msgs, setMsgs] = useState<ChatMessage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const scroller = useRef<ScrollViewInstance>(null);

  const load = useCallback(() => {
    homeChat(homeId).then((m) => { setMsgs(m); setError(null); }).catch((e) => setError(e instanceof Error ? e.message : 'Could not load messages'));
  }, [homeChat, homeId]);
  useEffect(load, [load, chatTick]);

  const send = async (text: string, media?: OutgoingMedia) => {
    const tmp: ChatMessage = { id: `tmp-${Date.now()}`, from: 'manager', text, at: 'now', pending: true,
      media: media ? { kind: media.kind, url: media.uri, seconds: media.seconds } : undefined };
    setMsgs((m) => [...(m ?? []), tmp]);
    try { await sendToHome(homeId, text, media); load(); }
    catch (e) { setMsgs((m) => (m ?? []).map((x) => (x.id === tmp.id ? { ...x, pending: false, failed: true } : x))); throw e; }
  };

  return (
    <Card style={{ paddingHorizontal: 0, paddingBottom: 0, overflow: 'hidden' }}>
      <View style={{ paddingHorizontal: 14 }}><SectionLabel>Chat with {familyName}</SectionLabel></View>
      <ScrollView ref={scroller} style={{ maxHeight: 420, backgroundColor: color.canvas }}
        onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: false })}
        contentContainerStyle={{ padding: 12, gap: 8 }}>
        {error ? <Text variant="small" tone={color.saffron700}>{error}</Text> : null}
        {msgs === null ? <Text variant="small" tone={color.muted}>Loading…</Text> : null}
        {msgs?.length === 0 ? <Text variant="small" tone={color.muted}>No messages yet.</Text> : null}
        {(msgs ?? []).map((m) => (
          <View key={m.id} style={{ alignItems: m.from === 'manager' ? 'flex-end' : 'flex-start' }}>
            <Bubble m={m} mine={m.from === 'manager'} />
          </View>
        ))}
      </ScrollView>
      <Composer placeholder="Reply to the family" onText={(t) => send(t)} onMedia={(m) => send('', m)} />
    </Card>
  );
}
