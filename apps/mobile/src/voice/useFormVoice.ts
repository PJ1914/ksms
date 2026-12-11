import { useRef, useState } from 'react';
import { parseSpeech, type VoiceField } from './parse';
import { fillForm, type VoiceBoxes } from './single-item';

/** Voice on a one-item form. `apply` fills the boxes as the sentence is spoken. */
export function useFormVoice() {
  const last = useRef<VoiceField | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const apply = (boxes: VoiceBoxes, text: string, final: boolean) => {
    const result = fillForm(parseSpeech(text), boxes, last.current, final);
    if (!final) return;
    last.current = result.last;
    setNote(result.note);
  };
  return { apply, note };
}
