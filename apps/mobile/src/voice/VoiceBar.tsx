import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Chip, PButton, PCard } from '@/pharmacy/kit';
import { pc } from '@/pharmacy/theme';

type Speech = typeof import('expo-speech-recognition').ExpoSpeechRecognitionModule;

/** Loaded this way so a build without the speech module (Expo Go) still opens the screen. */
const speech: Speech | null = (() => {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require('expo-speech-recognition') as { ExpoSpeechRecognitionModule: Speech })
      .ExpoSpeechRecognitionModule;
  } catch {
    return null;
  }
})();

const canListen = () => {
  try {
    return !!speech?.isRecognitionAvailable();
  } catch {
    return false;
  }
};

/** Indian English; it copes with Indian brand names far better than en-US. */
const LANGUAGE = 'en-IN';

/**
 * The mic button. The phone's own speech service does the listening (free, with partial results), and every
 * partial or finished sentence is handed to `onSpeech`. Renders nothing where speech is not available.
 */
export function VoiceBar({
  onSpeech,
  note,
  example,
}: {
  onSpeech: (text: string, final: boolean) => void;
  note: string | null;
  example: string;
}) {
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const wanted = useRef(false);
  const handler = useRef(onSpeech);
  handler.current = onSpeech;

  const begin = () => speech?.start({ lang: LANGUAGE, interimResults: true, continuous: true });

  useEffect(() => {
    if (!speech) return;
    const subs = [
      speech.addListener('result', (e) => {
        const text = e.results[0]?.transcript?.trim();
        if (!text) return;
        setHeard(text);
        handler.current(text, e.isFinal);
      }),
      speech.addListener('error', (e) => {
        if (e.error === 'no-speech' || e.error === 'aborted') return;
        wanted.current = false;
        setProblem(
          e.error === 'not-allowed'
            ? 'Allow the microphone for this app to speak your stock.'
            : e.error === 'network'
              ? 'Voice needs the internet. Type the details for now.'
              : 'Could not listen. Tap the mic to try again.',
        );
      }),
      // phones stop listening after a pause; keep going until the user taps Stop
      speech.addListener('end', () => {
        if (wanted.current) begin();
        else setListening(false);
      }),
    ];
    return () => {
      wanted.current = false;
      subs.forEach((s) => s.remove());
      speech.abort();
    };
  }, []);

  const toggle = async () => {
    if (!speech) return;
    if (listening) {
      wanted.current = false;
      speech.stop();
      setListening(false);
      return;
    }
    setProblem(null);
    setHeard('');
    const permission = await speech.requestPermissionsAsync();
    if (!permission.granted) {
      setProblem('Allow the microphone for this app to speak your stock.');
      return;
    }
    wanted.current = true;
    setListening(true);
    begin();
  };

  if (!canListen()) return null;
  return (
    <PCard tone={listening ? 'good' : undefined}>
      <PButton
        title={listening ? 'Stop listening' : 'Speak the stock'}
        icon={listening ? 'stop-circle' : 'mic'}
        variant={listening ? 'danger' : 'soft'}
        onPress={() => void toggle()}
      />
      {listening ? (
        <View style={{ marginTop: 8 }}>
          <Text style={s.heard}>{heard || 'Listening…'}</Text>
        </View>
      ) : (
        <Text style={s.sub}>{example}</Text>
      )}
      {note ? <Text style={s.warn}>{note}</Text> : null}
      {problem ? <Text style={s.warn}>{problem}</Text> : null}
    </PCard>
  );
}

/** "Which one?" when more than one product has the spoken name. */
export function VoiceChoices({
  names,
  onPick,
  onCancel,
}: {
  names: { id: string; name: string }[];
  onPick: (id: string) => void;
  onCancel: () => void;
}) {
  return (
    <PCard tone="warn">
      <Text style={s.heard}>Which one?</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginVertical: 6 }}>
        {names.map((n) => (
          <Chip key={n.id} label={n.name} selected={false} onPress={() => onPick(n.id)} />
        ))}
      </View>
      <PButton title="None of these" variant="ghost" small onPress={onCancel} />
    </PCard>
  );
}

const s = StyleSheet.create({
  heard: { fontSize: 15, fontWeight: '700', color: pc.ink },
  sub: { fontSize: 12.5, color: pc.muted, marginTop: 8 },
  warn: { fontSize: 13, color: pc.coral, marginTop: 8, fontWeight: '700' },
});
