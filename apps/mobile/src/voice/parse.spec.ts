import { matchProducts, parseSpeech, readNumber } from './parse';

const num = (field: string, value: string, unit?: string) => ({
  type: 'number',
  field,
  value,
  ...(unit ? { unit } : {}),
});

describe('parseSpeech', () => {
  it('reads the examples from the request', () => {
    expect(parseSpeech('Dolo 650')).toEqual([{ type: 'product', text: 'dolo 650', asked: false }]);
    expect(parseSpeech('ten strips')).toEqual([num('quantity', '10', 'STRIP')]);
    expect(parseSpeech('MRP thirty')).toEqual([num('mrp', '30')]);
    expect(parseSpeech('no, thirty-five')).toEqual([{ type: 'correct', value: '35' }]);
    expect(parseSpeech('batch AB123, expiry March 2027')).toEqual([
      { type: 'batch', value: 'AB123' },
      { type: 'month', field: 'expiry', value: '03/2027' },
    ]);
    expect(parseSpeech('next, Azithral 500')).toEqual([
      { type: 'product', text: 'azithral 500', asked: true },
    ]);
  });

  it('reads a whole line said in one breath', () => {
    expect(
      parseSpeech(
        'Dolo 650 ten strips two strips free cost 22.50 M.R.P. 30 rupees batch a b 1 2 expiry 3 27 gst 5 percent',
      ),
    ).toEqual([
      { type: 'product', text: 'dolo 650', asked: false },
      num('quantity', '10', 'STRIP'),
      num('free', '2', 'STRIP'),
      num('cost', '22.50'),
      num('mrp', '30'),
      { type: 'batch', value: 'AB12' },
      { type: 'month', field: 'expiry', value: '03/2027' },
      num('gst', '5'),
    ]);
  });

  it('keeps the unit that was said, so tablets are never counted as strips', () => {
    expect(parseSpeech('fifty tablets')).toEqual([num('quantity', '50', 'TAB')]);
    expect(parseSpeech('quantity 4 bags')).toEqual([num('quantity', '4', 'BAG')]);
  });

  it('reads dates in other ways', () => {
    expect(parseSpeech('expiry december twenty twenty seven')).toEqual([
      { type: 'month', field: 'expiry', value: '12/2027' },
    ]);
    expect(parseSpeech('made jan 26')).toEqual([{ type: 'month', field: 'mfd', value: '01/2026' }]);
  });

  it('does not treat a number inside a name as a quantity', () => {
    expect(parseSpeech('urea 45')).toEqual([{ type: 'product', text: 'urea 45', asked: false }]);
  });

  it('turns other talk into at most a name, never a number in a box', () => {
    const commands = parseSpeech('how are you uncle see you tomorrow');
    expect(commands.every((c) => c.type === 'product')).toBe(true);
  });
});

describe('readNumber', () => {
  it.each([
    ['thirty five', '35'],
    ['one hundred and twenty', '120'],
    ['two thousand five hundred', '2500'],
    ['twelve point five', '12.5'],
    ['650', '650'],
  ])('%s', (said, value) => {
    expect(readNumber(said.split(' '), 0)?.value).toBe(value);
  });
});

describe('matchProducts', () => {
  const hits = [
    { name: 'Dolo 500', extra: 'Paracetamol' },
    { name: 'Dolo 650', extra: 'Paracetamol' },
    { name: 'Azithral 500', extra: 'Azithromycin' },
  ];
  const names = (said: string) => matchProducts(said, hits).map((h) => h.name);

  it('asks when more than one product fits', () => {
    expect(names('dolo')).toEqual(['Dolo 500', 'Dolo 650']);
  });
  it('picks the one that fits', () => {
    expect(names('dolo 650')).toEqual(['Dolo 650']);
  });
  it('does not match 50 inside 500 or 650', () => {
    expect(names('dolo 50')).toEqual([]);
  });
  it('ignores talk that names nothing', () => {
    expect(names('see you tomorrow')).toEqual([]);
  });
});

describe('Hindi and Telugu number words', () => {
  it('reads quantities, prices and corrections', () => {
    expect(parseSpeech('das patta')).toEqual([num('quantity', '10', 'STRIP')]);
    expect(readNumber(['paanch', 'sau'], 0)).toEqual({ value: '500', used: 2 });
    expect(parseSpeech('MRP iravai aidu')).toEqual([num('mrp', '25')]);
    expect(parseSpeech('MRP pachees')).toEqual([num('mrp', '25')]);
    expect(parseSpeech('nahi paintees')).toEqual([{ type: 'correct', value: '35' }]);
    expect(parseSpeech('rendu strips')).toEqual([num('quantity', '2', 'STRIP')]);
  });
});
