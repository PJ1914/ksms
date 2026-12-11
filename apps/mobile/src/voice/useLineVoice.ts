import { useRef, useState } from 'react';
import { friendlyError } from '@/utils/errors';
import { parseSpeech, type VoiceCommand } from './parse';
import {
  choose,
  fill,
  runSentence,
  startVoice,
  type VoiceDeps,
  type VoiceLine,
  type VoiceProduct,
  type VoiceState,
} from './receive-voice';

/** Voice on a form with a list of items ("New stock arrived", "New purchase"). */
export function useLineVoice<P extends VoiceProduct, L extends VoiceLine<P>>({
  lines,
  setLines,
  deps,
  onError,
  adjust = (commands) => commands,
}: {
  lines: L[];
  setLines: (lines: L[]) => void;
  deps: VoiceDeps<P, L>;
  onError: (message: string) => void;
  /** Lets a screen rename or drop what it has no box for. */
  adjust?: (commands: VoiceCommand[]) => VoiceCommand[];
}) {
  const [voice, setVoice] = useState<VoiceState<P, L>>(() => startVoice([]));
  const voiceRef = useRef(voice);
  const linesRef = useRef(lines);
  linesRef.current = lines;
  /** The form as it was before the sentence being spoken now, while it is shown filling live. */
  const beforeSentence = useRef<VoiceState<P, L> | null>(null);
  const queue = useRef(Promise.resolve());

  const put = (next: L[]) => {
    linesRef.current = next;
    setLines(next);
  };
  const show = (next: VoiceState<P, L>) => {
    voiceRef.current = next;
    setVoice(next);
    put(next.lines);
  };
  const current = () => ({ ...voiceRef.current, lines: linesRef.current });

  const onSpeech = (text: string, final: boolean) => {
    const commands = adjust(parseSpeech(text));
    queue.current = queue.current
      .then(async () => {
        const before = beforeSentence.current ?? current();
        if (final) {
          beforeSentence.current = null;
          show(await runSentence(before, commands, deps));
          return;
        }
        // boxes fill while the sentence is still going; a new item is added once the sentence ends
        if (before.waiting || commands.some((c) => c.type === 'product')) return;
        beforeSentence.current = before;
        let live = before;
        for (const c of commands) if (c.type !== 'product') live = fill(live, c);
        put(live.lines);
      })
      .catch((e) => onError(friendlyError(e)));
  };

  return {
    onSpeech,
    note: voice.note,
    choices: voice.waiting?.choices ?? null,
    pick: (id: string) => {
      const product = voiceRef.current.waiting?.choices.find((p) => p.id === id);
      if (product) show(choose(current(), product, deps));
    },
    cancel: () => show({ ...current(), waiting: null }),
  };
}
