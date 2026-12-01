import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import {
  RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync,
  useAudioPlayer, useAudioPlayerStatus, useAudioRecorder,
} from 'expo-audio';
import { Text, Row } from '@/components/ui';
import type { ChatMessage, OutgoingMedia } from '@/data/types';
import { color, font } from '@/theme/tokens';

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** A voice note: play/pause with elapsed and total time. */
function VoiceNote({ url, seconds, mine }: { url?: string; seconds?: number; mine: boolean }) {
  const player = useAudioPlayer(url ? { uri: url } : null);
  const status = useAudioPlayerStatus(player);
  const total = status.duration || seconds || 0;
  const fg = mine ? '#fff' : color.ink;
  useEffect(() => { if (status.didJustFinish) player.seekTo(0); }, [status.didJustFinish, player]);
  return (
    <Row style={{ gap: 10, minWidth: 170 }}>
      <Pressable
        accessibilityRole="button" accessibilityLabel={status.playing ? 'Pause voice note' : 'Play voice note'}
        disabled={!url} onPress={() => (status.playing ? player.pause() : player.play())}
        style={[st.play, { backgroundColor: mine ? 'rgba(255,255,255,0.2)' : color.teal50 }]}>
        <Feather name={status.playing ? 'pause' : 'play'} size={18} color={mine ? '#fff' : color.teal700} />
      </Pressable>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={[st.track, { backgroundColor: mine ? 'rgba(255,255,255,0.3)' : color.line }]}>
          <View style={[st.fill, { width: `${total ? Math.min(100, (status.currentTime / total) * 100) : 0}%`, backgroundColor: fg }]} />
        </View>
        <Text variant="meta" tone={mine ? '#CFE7DF' : color.muted} style={{ fontSize: 11 }}>
          {status.playing || status.currentTime > 0 ? mmss(status.currentTime) : mmss(total)} · voice note
        </Text>
      </View>
    </Row>
  );
}

function Photo({ url }: { url?: string }) {
  const [open, setOpen] = useState(false);
  if (!url) return <View style={[st.photo, { alignItems: 'center', justifyContent: 'center' }]}><ActivityIndicator color={color.teal700} /></View>;
  return (
    <>
      <Pressable accessibilityRole="imagebutton" accessibilityLabel="Open photo" onPress={() => setOpen(true)}>
        <Image source={{ uri: url }} style={st.photo} resizeMode="cover" />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close photo" style={st.viewer} onPress={() => setOpen(false)}>
          <Image source={{ uri: url }} style={{ width: '100%', height: '80%' }} resizeMode="contain" />
          <Text variant="small" tone="#fff">Tap to close</Text>
        </Pressable>
      </Modal>
    </>
  );
}

/** Text, photo or voice note inside a bubble, plus time and sending state. */
export function Bubble({ m, mine, onRetry }: { m: ChatMessage; mine: boolean; onRetry?: () => void }) {
  const meta = mine ? '#CFE7DF' : color.muted;
  return (
    <View style={[mine ? st.me : st.them, m.media?.kind === 'image' && { padding: 4 }]}>
      {m.media?.kind === 'image' ? <Photo url={m.media.url} /> : null}
      {m.media?.kind === 'audio' ? <VoiceNote url={m.media.url} seconds={m.media.seconds} mine={mine} /> : null}
      {m.text ? (
        <Text variant="small" tone={mine ? '#fff' : color.ink} style={{ fontSize: 14, lineHeight: 20, paddingHorizontal: m.media?.kind === 'image' ? 8 : 0, paddingTop: m.media ? 6 : 0 }}>{m.text}</Text>
      ) : null}
      <Row style={{ gap: 4, justifyContent: 'flex-end', marginTop: 4, paddingHorizontal: m.media?.kind === 'image' ? 8 : 0, paddingBottom: m.media?.kind === 'image' ? 4 : 0 }}>
        {m.failed ? (
          <Pressable accessibilityRole="button" onPress={onRetry}>
            <Text variant="meta" tone="#FFD7C2" style={{ fontSize: 11 }}>Not sent{onRetry ? ' · tap to retry' : ''}</Text>
          </Pressable>
        ) : (
          <>
            <Text variant="meta" tone={meta} style={{ fontSize: 11 }}>{m.at}</Text>
            {mine ? <Feather name={m.pending ? 'clock' : 'check'} size={11} color={meta} /> : null}
          </>
        )}
      </Row>
    </View>
  );
}

/** Message box with photo (camera or gallery) and tap-to-record voice notes. */
export function Composer({ placeholder, onText, onMedia, prefill }: {
  placeholder: string;
  onText: (t: string) => Promise<void>;
  onMedia: (m: OutgoingMedia) => Promise<void>;
  prefill?: string;
}) {
  const [draft, setDraft] = useState('');
  const [tray, setTray] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rec, setRec] = useState<{ started: number } | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => { if (prefill) setDraft(prefill); }, [prefill]);
  useEffect(() => () => { if (tick.current) clearInterval(tick.current); }, []);

  const fail = (e: unknown, fallback: string) => setError(e instanceof Error ? e.message : fallback);

  const sendText = () => {
    const t = draft.trim();
    if (!t) return;
    setDraft('');
    setError(null);
    onText(t).catch((e) => fail(e, 'Message not sent'));
  };

  const pick = async (source: 'camera' | 'gallery') => {
    setTray(false);
    setError(null);
    try {
      if (source === 'camera') {
        const p = await ImagePicker.requestCameraPermissionsAsync();
        if (!p.granted) { setError('Allow camera access in your phone settings to take a photo.'); return; }
      }
      const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6 };
      const r = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      if (r.canceled || !r.assets?.[0]) return;
      await onMedia({ kind: 'image', uri: r.assets[0].uri });
    } catch (e) { fail(e, 'Photo not sent'); }
  };

  const startRec = async () => {
    setError(null);
    try {
      const p = await requestRecordingPermissionsAsync();
      if (!p.granted) { setError('Allow microphone access in your phone settings to send voice notes.'); return; }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      const started = Date.now();
      setRec({ started });
      setElapsed(0);
      tick.current = setInterval(() => setElapsed((Date.now() - started) / 1000), 250);
    } catch (e) { fail(e, 'Could not start recording'); }
  };

  const stopRec = async (send: boolean) => {
    if (tick.current) { clearInterval(tick.current); tick.current = null; }
    const secs = rec ? Math.max(1, Math.round((Date.now() - rec.started) / 1000)) : 0;
    setRec(null);
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      const uri = recorder.uri;
      if (send && uri && secs >= 1) await onMedia({ kind: 'audio', uri, seconds: secs });
    } catch (e) { fail(e, 'Voice note not sent'); }
  };

  if (rec) {
    return (
      <Row style={st.composer}>
        <Pressable accessibilityRole="button" accessibilityLabel="Cancel recording" onPress={() => stopRec(false)} style={st.round}>
          <Feather name="trash-2" size={18} color={color.saffron700} />
        </Pressable>
        <Row style={[st.input, { gap: 8 }]}>
          <View style={st.dot} />
          <Text variant="smallStrong">Recording {mmss(elapsed)}</Text>
        </Row>
        <Pressable accessibilityRole="button" accessibilityLabel="Send voice note" onPress={() => stopRec(true)} style={[st.round, st.primary]}>
          <Feather name="send" size={18} color="#fff" />
        </Pressable>
      </Row>
    );
  }

  return (
    <View>
      {error ? <Text variant="meta" tone={color.saffron700} style={{ paddingHorizontal: 14, paddingTop: 8 }}>{error}</Text> : null}
      {tray ? (
        <Row style={[st.tray]}>
          {Platform.OS !== 'web' ? (
            <Pressable accessibilityRole="button" onPress={() => pick('camera')} style={st.trayBtn}>
              <Feather name="camera" size={20} color={color.teal700} /><Text variant="smallStrong">Camera</Text>
            </Pressable>
          ) : null}
          <Pressable accessibilityRole="button" onPress={() => pick('gallery')} style={st.trayBtn}>
            <Feather name="image" size={20} color={color.teal700} /><Text variant="smallStrong">Photo</Text>
          </Pressable>
        </Row>
      ) : null}
      <Row style={st.composer}>
        <Pressable accessibilityRole="button" accessibilityLabel="Attach a photo" accessibilityState={{ expanded: tray }} onPress={() => setTray(!tray)} style={st.round}>
          <Feather name={tray ? 'x' : 'paperclip'} size={18} color={color.ink} />
        </Pressable>
        <TextInput
          accessibilityLabel={placeholder}
          placeholder={placeholder}
          placeholderTextColor={color.muted}
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={sendText}
          returnKeyType="send"
          multiline
          style={[st.input, { paddingTop: Platform.OS === 'ios' ? 12 : 8 }]}
        />
        <Pressable
          accessibilityRole="button" accessibilityLabel={draft.trim() ? 'Send message' : 'Record voice note'}
          onPress={draft.trim() ? sendText : startRec} style={[st.round, st.primary]}>
          <Feather name={draft.trim() ? 'send' : 'mic'} size={18} color="#fff" />
        </Pressable>
      </Row>
    </View>
  );
}

const st = StyleSheet.create({
  me: { maxWidth: '78%', backgroundColor: color.teal700, borderRadius: 16, borderBottomRightRadius: 4, paddingHorizontal: 12, paddingVertical: 10 },
  them: { maxWidth: '84%', backgroundColor: '#fff', borderWidth: 1, borderColor: color.line, borderRadius: 16, borderBottomLeftRadius: 4, paddingHorizontal: 12, paddingVertical: 10 },
  photo: { width: 220, height: 220, borderRadius: 12, backgroundColor: color.photo },
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 16 },
  play: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: 4 },
  composer: { backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: color.line, padding: 10, gap: 8, alignItems: 'flex-end' },
  round: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: color.line, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: color.teal700, borderWidth: 0 },
  input: { flex: 1, minHeight: 44, maxHeight: 120, borderRadius: 22, borderWidth: 1, borderColor: color.lineStrong, paddingHorizontal: 16, backgroundColor: color.canvas, fontFamily: font.body, fontSize: 14, color: color.ink, alignItems: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#D93F2B' },
  tray: { backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: color.line, paddingHorizontal: 10, paddingTop: 10, gap: 8 },
  trayBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 14, borderRadius: 12, backgroundColor: color.teal50 },
});
