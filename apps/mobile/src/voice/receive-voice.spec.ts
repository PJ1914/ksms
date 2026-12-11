import { matchProducts, parseSpeech } from './parse';
import {
  VoiceDeps,
  VoiceLine,
  VoiceProduct,
  VoiceState,
  choose,
  runSentence,
  startVoice,
} from './receive-voice';

const strip = { unitId: 'u-strip', code: 'STRIP', isPurchaseUnit: true };
const box = { unitId: 'u-box', code: 'BOX', isPurchaseUnit: true };
const products: VoiceProduct[] = [
  { id: '1', name: 'Dolo 500', units: [strip, box] },
  { id: '2', name: 'Dolo 650', units: [strip, box] },
  { id: '3', name: 'Azithral 500', units: [strip] },
];

let n = 0;
const deps: VoiceDeps<VoiceProduct, VoiceLine> = {
  find: async (name) => matchProducts(name, products),
  newLine: (med) => ({
    uid: `line-${++n}`,
    med,
    unitId: strip.unitId,
    unitCode: 'STRIP',
    quantity: '',
    free: '',
    cost: '',
    mrp: '',
    batch: '',
    expiry: '',
    mfd: '',
    discount: '',
    gst: '',
  }),
};

type State = VoiceState<VoiceProduct, VoiceLine>;
async function say(...sentences: string[]): Promise<State> {
  let state: State = startVoice([]);
  for (const s of sentences) state = await runSentence(state, parseSpeech(s), deps);
  return state;
}

describe('speaking into New stock arrived', () => {
  it('fills two lines, with a correction', async () => {
    const state = await say(
      'Dolo 650',
      'ten strips',
      'MRP thirty',
      'no, thirty-five',
      'batch AB123, expiry March 2027',
      'next, Azithral 500',
      'quantity 4',
    );
    expect(state.lines).toHaveLength(2);
    expect(state.lines[0]).toMatchObject({
      med: { name: 'Dolo 650' },
      quantity: '10',
      mrp: '35',
      batch: 'AB123',
      expiry: '03/2027',
    });
    expect(state.lines[1]).toMatchObject({ med: { name: 'Azithral 500' }, quantity: '4' });
  });

  it('asks which one, and fills the held values after the user picks', async () => {
    const state = await say('Dolo', 'ten strips');
    expect(state.lines).toHaveLength(0);
    expect(state.waiting?.choices.map((c) => c.name)).toEqual(['Dolo 500', 'Dolo 650']);
    const picked = choose(state, state.waiting!.choices[0]!, deps);
    expect(picked.lines[0]).toMatchObject({ med: { name: 'Dolo 500' }, quantity: '10' });
    expect(picked.waiting).toBeNull();
  });

  it('never puts a tablet count into a strips box', async () => {
    const state = await say('Dolo 650', 'fifty tablets');
    expect(state.lines[0]!.quantity).toBe('');
    expect(state.note).toContain('not TAB');
  });

  it('switches the unit when the item is bought in it', async () => {
    const state = await say('Dolo 650', 'two boxes');
    expect(state.lines[0]).toMatchObject({ quantity: '2', unitCode: 'BOX', unitId: 'u-box' });
  });

  it('ignores chatting with a customer', async () => {
    const state = await say('Dolo 650', 'how are you uncle', 'give me two strips');
    expect(state.lines).toHaveLength(1);
    expect(state.lines[0]!.quantity).toBe('');
  });
});
