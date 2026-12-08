import {
  type CatalogueMedicine,
  catalogueReady,
  saltLine,
  scheduleAdvice,
  subtitle,
  toImportRow,
} from './catalogue';

const base: CatalogueMedicine = {
  id: 1,
  name: 'Augmentin 625 Duo Tablet',
  company: 'Glaxo SmithKline Pharmaceuticals Ltd',
  form: 'TABLET',
  dosageForm: 'Tablet',
  packLabel: 'strip of 10 tablets',
  packQuantity: 10,
  salts: [
    { name: 'Amoxycillin', strength: '500mg' },
    { name: 'Clavulanic Acid', strength: '125mg' },
  ],
  genericName: 'Amoxycillin + Clavulanic Acid',
  strength: '500mg + 125mg',
  compositionIncomplete: false,
  topical: false,
  discontinued: false,
  scheduleSuggestion: { schedule: 'H', basis: 'LISTED', source: 'Schedule H: Clavulanic Acid' },
  inShop: false,
};

describe('medicine list helpers', () => {
  it('needs 3 letters or digits, ignoring spaces and hyphens', () => {
    expect(catalogueReady('do')).toBe(false);
    expect(catalogueReady('d-o ')).toBe(false);
    expect(catalogueReady('dol')).toBe(true);
  });

  it('builds display lines', () => {
    expect(subtitle(base)).toBe('Glaxo SmithKline Pharmaceuticals Ltd · strip of 10 tablets');
    expect(saltLine(base)).toBe('Amoxycillin 500mg + Clavulanic Acid 125mg');
  });

  it('explains the schedule, and never treats a missing one as "none"', () => {
    expect(scheduleAdvice(base)).toBe(
      'Suggested: Schedule H (Clavulanic Acid is in Schedule H). Confirm it on the pack.',
    );
    expect(
      scheduleAdvice({
        ...base,
        scheduleSuggestion: {
          schedule: 'H',
          basis: 'CLASS',
          source: 'Schedule H (class: Antibiotics)',
        },
      }),
    ).toContain('(class: Antibiotics) is in Schedule H');
    expect(scheduleAdvice({ ...base, scheduleSuggestion: null })).toMatch(/Check the pack/);
    expect(scheduleAdvice({ ...base, topical: true })).toMatch(
      /exempt unless they contain a steroid/,
    );
  });

  it('makes an import row within the API limits', () => {
    expect(toImportRow(base, 'H')).toEqual({
      name: 'Augmentin 625 Duo Tablet',
      genericName: 'Amoxycillin + Clavulanic Acid',
      form: 'TABLET',
      schedule: 'H',
      strength: '500mg + 125mg',
      manufacturer: 'Glaxo SmithKline Pharmaceuticals Ltd',
      dosageForm: 'Tablet',
      packSize: 'strip of 10 tablets',
      packQuantity: 10,
    });
    const syrup = toImportRow(
      { ...base, form: 'SYRUP', packQuantity: null, genericName: null, name: 'X'.repeat(200) },
      'NONE',
    );
    expect(syrup.name).toHaveLength(150);
    expect(syrup.genericName).toHaveLength(160);
    expect(syrup).not.toHaveProperty('packQuantity');
  });
});
