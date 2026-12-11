/**
 * Applies spoken commands to the lines of "New stock arrived". Nothing here saves anything: it only fills boxes,
 * and it refuses rather than guesses (unknown name, two products with that name, a unit the item is not bought in).
 */
import type { VoiceCommand } from './parse';

export interface VoiceProduct {
  id: string;
  name: string;
  units: { unitId: string; code: string; isPurchaseUnit: boolean }[];
}

export interface VoiceLine<P extends VoiceProduct = VoiceProduct> {
  uid: string;
  med: P;
  unitId: string;
  unitCode: string;
  quantity: string;
  free: string;
  cost: string;
  mrp: string;
  batch: string;
  expiry: string;
  mfd: string;
  discount: string;
  gst: string;
}

type Key = 'quantity' | 'free' | 'cost' | 'mrp' | 'batch' | 'expiry' | 'mfd' | 'discount' | 'gst';

export interface VoiceState<P extends VoiceProduct, L extends VoiceLine<P>> {
  lines: L[];
  /** The box filled last, so "no, thirty five" knows what to replace. */
  last: { uid: string; key: Key } | null;
  /** More than one product fits what was said: nothing more is filled until the user picks one. */
  waiting: { choices: P[]; commands: VoiceCommand[] } | null;
  note: string | null;
}

export const startVoice = <P extends VoiceProduct, L extends VoiceLine<P>>(
  lines: L[],
): VoiceState<P, L> => ({ lines, last: null, waiting: null, note: null });

/** Fills boxes of the newest line. */
export function fill<P extends VoiceProduct, L extends VoiceLine<P>>(
  state: VoiceState<P, L>,
  command: Exclude<VoiceCommand, { type: 'product' }>,
): VoiceState<P, L> {
  if (state.waiting) {
    const commands = [...state.waiting.commands, command];
    return { ...state, waiting: { ...state.waiting, commands } };
  }
  if (command.type === 'correct') {
    const { last } = state;
    if (!last || last.key === 'batch' || last.key === 'expiry' || last.key === 'mfd') {
      return { ...state, note: 'Say the field again, for example "MRP 35".' };
    }
    return {
      ...state,
      lines: state.lines.map((l) => (l.uid === last.uid ? { ...l, [last.key]: command.value } : l)),
      note: null,
    };
  }
  const line = state.lines[state.lines.length - 1];
  if (!line) return { ...state, note: 'Say the name of the item first.' };
  if (command.type === 'number' && command.field === 'sell') {
    return { ...state, note: 'Say "cost" for what you paid, or "MRP" for the printed price.' };
  }

  let patch: Partial<VoiceLine>;
  let key: Key;
  if (command.type === 'batch') {
    key = 'batch';
    patch = { batch: command.value };
  } else if (command.type === 'month') {
    key = command.field;
    patch = { [command.field]: command.value };
  } else {
    key = command.field as Key;
    patch = { [command.field]: command.value };
    if (command.unit && command.unit !== line.unitCode) {
      const unit = line.med.units.find((u) => u.isPurchaseUnit && u.code === command.unit);
      if (!unit) {
        return {
          ...state,
          note: `${line.med.name} is bought in ${line.unitCode}, not ${command.unit}. Quantity not filled.`,
        };
      }
      patch = { ...patch, unitId: unit.unitId, unitCode: unit.code };
    }
  }
  return {
    ...state,
    lines: state.lines.map((l) => (l.uid === line.uid ? { ...l, ...patch } : l)),
    last: { uid: line.uid, key },
    note: null,
  };
}

export interface VoiceDeps<P extends VoiceProduct, L extends VoiceLine<P>> {
  /** The shop's products that really match the spoken name. */
  find(name: string): Promise<P[]>;
  newLine(product: P): L | null;
}

function addLine<P extends VoiceProduct, L extends VoiceLine<P>>(
  state: VoiceState<P, L>,
  product: P,
  deps: VoiceDeps<P, L>,
): VoiceState<P, L> {
  const line = deps.newLine(product);
  if (!line) return { ...state, note: `${product.name} has no unit it can be bought in.` };
  return { ...state, lines: [...state.lines, line], last: null, waiting: null, note: null };
}

/** The user picked one of the choices: add it and fill what was said while we were asking. */
export function choose<P extends VoiceProduct, L extends VoiceLine<P>>(
  state: VoiceState<P, L>,
  product: P,
  deps: VoiceDeps<P, L>,
): VoiceState<P, L> {
  const held = state.waiting?.commands ?? [];
  let next = addLine({ ...state, waiting: null }, product, deps);
  for (const c of held) if (c.type !== 'product') next = fill(next, c);
  return next;
}

/** One finished sentence. */
export async function runSentence<P extends VoiceProduct, L extends VoiceLine<P>>(
  state: VoiceState<P, L>,
  commands: VoiceCommand[],
  deps: VoiceDeps<P, L>,
): Promise<VoiceState<P, L>> {
  let next: VoiceState<P, L> = { ...state, note: null };
  for (const command of commands) {
    if (command.type !== 'product') {
      next = fill(next, command);
      continue;
    }
    const found = await deps.find(command.text);
    if (found.length === 1) {
      next = addLine(next, found[0]!, deps);
    } else if (found.length > 1) {
      next = { ...next, waiting: { choices: found.slice(0, 8), commands: [] }, note: null };
    } else {
      // Not a product: other talk. Whatever followed it in this sentence is not filled either, because it
      // would land on the wrong line.
      const more = commands.indexOf(command) < commands.length - 1;
      return {
        ...next,
        note: command.asked || more ? `No item called "${command.text}". Nothing filled.` : null,
      };
    }
  }
  return next;
}
