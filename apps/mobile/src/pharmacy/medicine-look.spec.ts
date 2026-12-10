import { medicineLook } from './medicine-look';

describe('medicineLook', () => {
  it('uses the dosage form first', () => {
    expect(medicineLook('Digene', 'Gel').icon).toBe('lotion-outline');
    expect(medicineLook('Pan 40', 'Tablet').icon).toBe('pill');
  });

  it('falls back to words in the name', () => {
    expect(medicineLook('Benadryl Cough Syrup 100ml').icon).toBe('bottle-tonic-plus-outline');
    expect(medicineLook('Volini Gel 30g').icon).toBe('lotion-outline');
    expect(medicineLook('Ciplox Eye Drops').icon).toBe('eyedropper');
    expect(medicineLook('Becosules Capsules').icon).toBe('pill-multiple');
  });

  it('then the unit it is counted in, then the medical bag', () => {
    expect(medicineLook('Telma 40', null, 'TAB').icon).toBe('pill');
    expect(medicineLook('Volini', null, 'PCS').icon).toBe('medical-bag');
  });
});
