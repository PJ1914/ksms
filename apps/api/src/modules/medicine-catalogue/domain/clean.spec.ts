import {
  companyKey,
  compositionOf,
  dosageFormOf,
  fitJoined,
  formOf,
  isTopical,
  parseComposition,
  parsePack,
  searchKey,
  tidy,
} from './clean';

describe('medicine catalogue cleaning', () => {
  it('tidies spaces, odd dashes and invisible characters', () => {
    expect(tidy('  Dolo\u00a0 650 ')).toBe('Dolo 650');
    expect(tidy('Ab\u2013Flo  N')).toBe('Ab-Flo N');
    expect(tidy('X\u200By')).toBe('X y');
    expect(tidy(null)).toBe('');
  });

  it('search key ignores case, spaces and hyphens', () => {
    expect(searchKey('Dolo-650 Tablet')).toBe('dolo650tablet');
    expect(searchKey('dolo 650')).toBe('dolo650');
    expect(searchKey('DOLO650')).toBe('dolo650');
  });

  it('company spellings merge', () => {
    expect(companyKey('Sun Pharma Ltd.')).toBe(companyKey('Sun  Pharma Limited'));
    expect(companyKey('A & B Pvt Ltd')).toBe(companyKey('A and B Private Limited'));
    expect(companyKey('Cipla Ltd')).not.toBe(companyKey('Cipla Health Ltd'));
  });

  it('parses pack labels', () => {
    expect(parsePack('strip of 10 tablets')).toEqual({
      label: 'strip of 10 tablets',
      container: 'strip',
      quantity: '10',
      unit: 'tablets',
    });
    expect(parsePack('Bottle of 100 ml Syrup')!.unit).toBe('ml syrup');
    expect(parsePack('prefilled syringe of 0.5 ml Injection')!.quantity).toBe('0.5');
    expect(parsePack('kit')).toEqual({ label: 'kit', container: '', quantity: null, unit: '' });
    expect(parsePack('  ')).toBeNull();
  });

  it('maps pack units to the app form', () => {
    const f = (label: string, name = 'X') => formOf(parsePack(label), name);
    expect(f('strip of 10 tablets')).toBe('TABLET');
    expect(f('strip of 10 tablet sr')).toBe('TABLET');
    expect(f('strip of 15 capsules')).toBe('CAPSULE');
    expect(f('strip of 10 soft gelatin capsules')).toBe('CAPSULE');
    expect(f('bottle of 60 ml syrup')).toBe('SYRUP');
    expect(f('bottle of 30 ml dry syrup')).toBe('SYRUP');
    expect(f('bottle of 60 ml oral suspension')).toBe('SYRUP');
    expect(f('vial of 1 injection')).toBe('INJECTION');
    expect(f('vial of 1 powder for injection')).toBe('INJECTION');
    expect(f('pre-filled pen of 3 ml')).toBe('INJECTION');
    expect(f('tube of 15 gm cream')).toBe('OINTMENT');
    expect(f('tube of 20 gm gel')).toBe('OINTMENT');
    expect(f('bottle of 10 ml eye drop')).toBe('OTHER');
    expect(f('bottle of 100 ml lotion')).toBe('OTHER');
    expect(f('kit', 'Something Tablet')).toBe('TABLET');
  });

  it('readable dosage form', () => {
    expect(dosageFormOf(parsePack('strip of 10 tablet sr'), 'TABLET')).toBe('Tablet SR');
    expect(dosageFormOf(parsePack('bottle of 10 ml eye drop'), 'OTHER')).toBe('Eye Drop');
    expect(dosageFormOf(parsePack('strip of 10 tablets'), 'TABLET')).toBe('Tablet');
    expect(dosageFormOf(null, 'SYRUP')).toBe('Syrup');
  });

  it('knows external-use packs', () => {
    expect(isTopical(parsePack('tube of 15 gm cream'))).toBe(true);
    expect(isTopical(parsePack('bottle of 100 ml lotion'))).toBe(true);
    expect(isTopical(parsePack('strip of 10 tablets'))).toBe(false);
  });

  it('splits compositions, keeping "+" inside brackets', () => {
    expect(parseComposition('Amoxycillin  (500mg) +  Clavulanic Acid (125mg)')).toEqual([
      { name: 'Amoxycillin', strength: '500mg' },
      { name: 'Clavulanic Acid', strength: '125mg' },
    ]);
    expect(parseComposition('Vitamin (A+D) (100 IU)')).toEqual([
      { name: 'Vitamin (A+D)', strength: '100IU' },
    ]);
    expect(parseComposition('Paracetamol')).toEqual([{ name: 'Paracetamol', strength: null }]);
    expect(parseComposition('Lactic acid bacillus (NA)')).toEqual([
      { name: 'Lactic acid bacillus', strength: null },
    ]);
    expect(parseComposition('')).toEqual([]);
  });

  it('uses the full composition when present, else the two short columns (flagged)', () => {
    const full = compositionOf('A (1mg) + B (2mg) + C (3mg)', 'A (1mg)', 'B (2mg)');
    expect(full.salts.map((s) => s.name)).toEqual(['A', 'B', 'C']);
    expect(full.incomplete).toBe(false);
    expect(full.text).toBe('A (1mg) + B (2mg) + C (3mg)');

    const short = compositionOf('', ' Amoxycillin  (500mg) ', '  Clavulanic Acid (125mg)');
    expect(short.text).toBe('Amoxycillin (500mg) + Clavulanic Acid (125mg)');
    expect(short.incomplete).toBe(true);

    const single = compositionOf('', 'Paracetamol (650mg)', '');
    expect(single.incomplete).toBe(false);
    expect(single.salts).toEqual([{ name: 'Paracetamol', strength: '650mg' }]);
  });

  it('fits joined values into a length limit without cutting words', () => {
    expect(fitJoined(['a', 'b'], 20)).toBe('a + b');
    expect(fitJoined(['aaaa', 'bbbb', 'cccc'], 14)).toBe('aaaa ...');
    expect(fitJoined(['aaaa', 'bbbb', 'cccc'], 16).length).toBeLessThanOrEqual(16);
  });
});
