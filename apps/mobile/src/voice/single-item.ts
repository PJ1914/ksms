/**
 * Voice for a form about one item (add / remove stock, new product, new medicine). The screen says which boxes
 * it has; anything it has no box for is reported, never put somewhere else.
 */
import type { VoiceCommand, VoiceField } from './parse';

export interface VoiceBoxes {
  /** Present only on "new item" forms. Filled when it is empty, or when the user says "add ..." or "next ...". */
  name?: { value: string; set: (text: string) => void };
  /** A number box. Return a message to refuse the value (for example a unit that does not fit). */
  number: Partial<Record<VoiceField, (value: string, unit?: string) => string | void>>;
  batch?: (value: string) => void;
  /** Months arrive as MM/YYYY. */
  expiry?: (value: string) => void;
  made?: (value: string) => void;
}

const WORDS: Record<VoiceField, string> = {
  quantity: 'a quantity',
  free: 'free quantity',
  cost: 'a buying price',
  mrp: 'MRP',
  gst: 'GST',
  discount: 'discount',
  sell: 'a selling price',
};

export interface VoiceResult {
  /** The number box filled last, for "no, thirty five". */
  last: VoiceField | null;
  note: string | null;
}

/** "dolo 650" → "Dolo 650" */
const asName = (text: string) => text.replace(/\b[a-z]/g, (c) => c.toUpperCase());

export function fillForm(
  commands: VoiceCommand[],
  boxes: VoiceBoxes,
  last: VoiceField | null,
  /** false while the sentence is still being spoken; the name waits until it is finished. */
  final: boolean,
): VoiceResult {
  let note: string | null = null;
  const missing = (what: string) => (note = `This form has no box for ${what}.`);
  for (const c of commands) {
    if (c.type === 'product') {
      if (final && boxes.name && (c.asked || !boxes.name.value.trim())) {
        boxes.name.set(asName(c.text));
      }
    } else if (c.type === 'number') {
      const box = boxes.number[c.field];
      if (!box) missing(WORDS[c.field]);
      else {
        const refused = box(c.value, c.unit);
        if (refused) note = refused;
        else last = c.field;
      }
    } else if (c.type === 'correct') {
      const box = last ? boxes.number[last] : undefined;
      if (box) box(c.value);
      else note = 'Say the box again, for example "MRP 35".';
    } else if (c.type === 'batch') {
      if (boxes.batch) boxes.batch(c.value);
      else missing('a batch number');
    } else {
      const box = c.field === 'expiry' ? boxes.expiry : boxes.made;
      if (box) box(c.value);
      else missing(c.field === 'expiry' ? 'expiry' : 'the made date');
    }
  }
  return { last, note };
}
