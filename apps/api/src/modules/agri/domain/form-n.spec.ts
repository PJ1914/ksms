import Decimal from 'decimal.js';
import { rollForward, type DayMovement } from './form-n';

const mv = (date: string, over: Partial<DayMovement> = {}): DayMovement => ({
  date,
  received: new Decimal(0),
  returned: new Decimal(0),
  sold: new Decimal(0),
  other: new Decimal(0),
  suppliers: null,
  ...over,
});

describe('rollForward (Form N)', () => {
  it('gives one row per day and each opening is the closing of the day before', () => {
    const rows = rollForward('2026-06-01', '2026-06-04', new Decimal(100), [
      mv('2026-06-02', { received: new Decimal(50), suppliers: 'IFFCO' }),
      mv('2026-06-03', { sold: new Decimal(30), other: new Decimal(2) }),
    ]);
    expect(rows.map((r) => r.date)).toEqual([
      '2026-06-01',
      '2026-06-02',
      '2026-06-03',
      '2026-06-04',
    ]);
    expect(rows.map((r) => r.opening.toString())).toEqual(['100', '100', '150', '118']);
    expect(rows.map((r) => r.closing.toString())).toEqual(['100', '150', '118', '118']);
    expect(rows[1]!.suppliers).toBe('IFFCO');
  });

  it('closing = opening + received + returned - sold - other on every row', () => {
    const rows = rollForward('2026-06-01', '2026-06-03', new Decimal('10.5'), [
      mv('2026-06-01', { received: new Decimal('2.25'), sold: new Decimal('1.125') }),
      mv('2026-06-02', { returned: new Decimal('0.5'), other: new Decimal('0.25') }),
    ]);
    for (const r of rows) {
      expect(r.closing.toString()).toBe(
        r.opening.plus(r.received).plus(r.returned).minus(r.sold).minus(r.other).toString(),
      );
    }
    expect(rows[2]!.closing.toString()).toBe('11.875');
  });

  it('stays exact with decimals (no float error)', () => {
    const rows = rollForward('2026-06-01', '2026-06-01', new Decimal('0.1'), [
      mv('2026-06-01', { received: new Decimal('0.2') }),
    ]);
    expect(rows[0]!.closing.toString()).toBe('0.3');
  });

  it('works across a month end and a single day range', () => {
    const rows = rollForward('2026-02-27', '2026-03-01', new Decimal(1), []);
    expect(rows.map((r) => r.date)).toEqual(['2026-02-27', '2026-02-28', '2026-03-01']);
    expect(rollForward('2026-06-05', '2026-06-05', new Decimal(7), [])).toHaveLength(1);
  });
});
