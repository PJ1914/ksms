import { attentionRows, billWhen, changeChip, paidTone, weekBars } from './home';

describe('changeChip', () => {
  it('words the change against the same time yesterday', () => {
    expect(changeChip('good', 12)).toBe('↑ 12% vs same time yesterday');
    expect(changeChip('quiet', -24)).toBe('↓ 24% vs same time yesterday');
    expect(changeChip('steady', 0)).toBe('Same as yesterday');
    expect(changeChip('steady', null)).toBeNull();
    expect(changeChip('open', null)).toBe('No bills yet');
  });
});

describe('weekBars', () => {
  const week = [
    { date: '2026-12-01', netSales: '0.00' },
    { date: '2026-12-02', netSales: '5000.00' },
    { date: '2026-12-03', netSales: '10000.00' },
  ];

  it('scales to the best day, marks today, and keeps a stub for an empty day', () => {
    const { bars, total } = weekBars(week, 80);
    expect(bars.map((b) => b.height)).toEqual([4, 40, 80]);
    expect(bars.map((b) => b.label)).toEqual(['Tue', 'Wed', 'Today']);
    expect(bars.map((b) => b.today)).toEqual([false, false, true]);
    expect(total).toBe('15000.00');
  });

  it('never divides by zero when nothing was sold', () => {
    const { bars, total } = weekBars(week.map((d) => ({ ...d, netSales: '0.00' })));
    expect(bars.every((b) => b.height === 4)).toBe(true);
    expect(total).toBe('0.00');
  });

  it('keeps a small day visible', () => {
    const { bars } = weekBars([
      { date: '2026-12-02', netSales: '1.00' },
      { date: '2026-12-03', netSales: '10000.00' },
    ]);
    expect(bars[0]!.height).toBe(6);
  });
});

describe('billWhen', () => {
  it('shows the time for today and the date for an earlier day, in India time', () => {
    // 05:12 UTC is 10:42 am in India
    expect(billWhen('2026-12-03T05:12:00Z', '2026-12-03')).toBe('10:42 am');
    expect(billWhen('2026-12-03T10:00:00Z', '2026-12-03')).toBe('3:30 pm');
    // 20:00 UTC on the 2nd is 1:30 am on the 3rd in India: still "today" there
    expect(billWhen('2026-12-02T20:00:00Z', '2026-12-03')).toBe('1:30 am');
    expect(billWhen('2026-12-01T05:00:00Z', '2026-12-03')).toBe('1 Dec');
    expect(billWhen('not a date', '2026-12-03')).toBe('');
  });
});

describe('attentionRows', () => {
  it('lists only what needs doing, the missing prices first and in red', () => {
    const r = attentionRows({ missingCosts: 167, lowStock: 5, expiring: 1 });
    expect(r.rows.map((x) => x.key)).toEqual(['costs', 'low', 'expiring']);
    expect(r.rows[0]).toMatchObject({ text: '167 products have no buying price', urgent: true });
    expect(r.rows[1]!.text).toBe('5 items low on stock');
    expect(r.rows[2]!.text).toBe('1 item expires within 30 days');
    expect(attentionRows({ missingCosts: 0, lowStock: 0, expiring: 3 }).rows[0]!.text).toBe(
      '3 items expire within 30 days',
    );
    expect(attentionRows({ missingCosts: 1, lowStock: 0, expiring: 0 }).rows[0]!.text).toBe(
      '1 product has no buying price',
    );
  });

  it('says all good only when something is known and all of it is zero', () => {
    expect(attentionRows({ missingCosts: 0, lowStock: 0, expiring: 0 })).toMatchObject({
      allGood: true,
      known: true,
    });
    expect(attentionRows({ missingCosts: null, lowStock: 0, expiring: null })).toMatchObject({
      allGood: true,
    });
    // a role that may not see any of it gets neither a list nor "all good"
    expect(attentionRows({ missingCosts: null, lowStock: null, expiring: null })).toEqual({
      rows: [],
      allGood: false,
      known: false,
    });
    expect(attentionRows({ missingCosts: 0, lowStock: 2, expiring: 0 }).allGood).toBe(false);
  });
});

describe('paidTone', () => {
  it('stands out only for money still owed', () => {
    expect(paidTone('KHATA')).toBe('khata');
    expect(paidTone('PART')).toBe('khata');
    expect(paidTone('CASH')).toBe('cash');
    expect(paidTone('UPI')).toBe('upi');
    expect(paidTone('SPLIT')).toBe('upi');
  });
});
