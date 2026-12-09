import {
  SCHEDULE_LIST_SIZES,
  scheduleForComposition,
  scheduleForSubstance,
  substanceKey,
} from './schedules';

describe('schedule suggestions', () => {
  it('has the official list sizes (H1 48 + Pregabalin, X 16 + Esketamine)', () => {
    expect(SCHEDULE_LIST_SIZES.H1).toBe(49);
    expect(SCHEDULE_LIST_SIZES.X).toBe(17);
    expect(SCHEDULE_LIST_SIZES.H).toBeGreaterThan(480);
  });

  it('normalises salt words and spellings', () => {
    expect(substanceKey('Amlodipine Besylate')).toBe('amlodipine');
    expect(substanceKey('Amoxycillin')).toBe('amoxicillin');
    expect(substanceKey('Sodium Valproate')).toBe('valproate');
    expect(substanceKey('Valproic Acid')).toBe('valproate');
    expect(substanceKey('Clobetasone 17-Butyrate')).toBe('clobetasone');
    expect(substanceKey('Potassium Chloride')).toBe('potassium chloride');
    expect(substanceKey('Sulphamethoxazole')).toBe('sulfamethoxazole');
  });

  it.each([
    ['Alprazolam', 'H1', 'LISTED'],
    ['Levofloxacin Hemihydrate', 'H1', 'LISTED'],
    ['Cefixime', 'H1', 'LISTED'],
    ['Tramadol Hydrochloride', 'H1', 'LISTED'],
    ['Pregabalin', 'H1', 'LISTED'],
    ['Ketamine', 'X', 'LISTED'],
    ['Methylphenidate Hydrochloride', 'X', 'LISTED'],
    ['Atorvastatin', 'H', 'LISTED'],
    ['Amlodipine', 'H', 'LISTED'],
    ['Pantoprazole', 'H', 'LISTED'],
    ['Cetirizine', 'H', 'LISTED'],
    ['Amoxycillin', 'H', 'CLASS'],
    ['Azithromycin', 'H', 'CLASS'],
    ['Prednisolone', 'H', 'LISTED'],
    ['Deflazacort', 'H', 'CLASS'],
    ['Insulin Glargine', 'H', 'CLASS'],
    ['Insulin Human', 'H', 'LISTED'],
  ])('%s -> %s (%s)', (name, schedule, basis) => {
    const m = scheduleForSubstance(name);
    expect(m?.schedule).toBe(schedule);
    expect(m?.basis).toBe(basis);
  });

  it.each(['Paracetamol', 'Caffeine', 'Vitamin D3', 'Zinc', 'Calcium', 'Ascorbic Acid'])(
    '%s has no suggestion',
    (name) => {
      expect(scheduleForSubstance(name)).toBeNull();
    },
  );

  it('does not match a different substance that only shares a prefix', () => {
    // "estradiol" must not match "estradiolx"; only whole words after the key
    expect(scheduleForSubstance('Atenololx')).toBeNull();
  });

  it('a combination takes the strictest salt', () => {
    expect(scheduleForComposition(['Paracetamol', 'Tramadol'], 'TABLET')?.schedule).toBe('H1');
    expect(scheduleForComposition(['Amoxycillin', 'Clavulanic Acid'], 'TABLET')).toMatchObject({
      schedule: 'H',
      basis: 'LISTED',
    });
    expect(scheduleForComposition(['Paracetamol', 'Caffeine'], 'TABLET')).toBeNull();
  });

  it('parenteral iron is Schedule H only as an injection', () => {
    expect(scheduleForComposition(['Iron Sucrose'], 'INJECTION')?.schedule).toBe('H');
    expect(scheduleForComposition(['Ferrous Ascorbate'], 'TABLET')).toBeNull();
  });
});
