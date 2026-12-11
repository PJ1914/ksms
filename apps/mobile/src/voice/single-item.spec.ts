import { parseSpeech } from './parse';
import { VoiceBoxes, fillForm } from './single-item';

function form() {
  const v: Record<string, string> = { name: '' };
  const boxes = (): VoiceBoxes => ({
    name: { value: v.name!, set: (t) => (v.name = t) },
    number: {
      sell: (x) => void (v.sell = x),
      cost: (x) => void (v.cost = x),
      quantity: (x, unit) => {
        if (unit && unit !== 'PCS') return `This is counted in PCS, not ${unit}.`;
        v.quantity = x;
      },
    },
  });
  return { v, boxes };
}

describe('voice on a one-item form', () => {
  it('fills the name and the prices, with a correction', () => {
    const { v, boxes } = form();
    let r = fillForm(parseSpeech('parle g selling price ten'), boxes(), null, true);
    r = fillForm(parseSpeech('buying price eight'), boxes(), r.last, true);
    fillForm(parseSpeech('no 7'), boxes(), r.last, true);
    expect(v).toEqual({ name: 'Parle G', sell: '10', cost: '7' });
  });

  it('keeps the name when other talk follows', () => {
    const { v, boxes } = form();
    fillForm(parseSpeech('maggi'), boxes(), null, true);
    fillForm(parseSpeech('see you tomorrow'), boxes(), null, true);
    expect(v.name).toBe('Maggi');
  });

  it('refuses a unit that does not fit, and says when there is no box', () => {
    const { v, boxes } = form();
    expect(fillForm(parseSpeech('five boxes'), boxes(), null, true).note).toContain('not BOX');
    expect(v.quantity).toBeUndefined();
    expect(fillForm(parseSpeech('MRP 30'), boxes(), null, true).note).toContain('no box for MRP');
  });

  it('does not take the name from half a sentence', () => {
    const { v, boxes } = form();
    fillForm(parseSpeech('par'), boxes(), null, false);
    expect(v.name).toBe('');
  });
});
