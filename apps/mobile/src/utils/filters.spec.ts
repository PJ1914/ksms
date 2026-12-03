import {
  type FilterSection,
  activeFilterCount,
  amountProblem,
  clearAllFilters,
  clearFilter,
  customDateProblem,
  dateLabel,
  dateRange,
  filterChips,
  filterDefaults,
} from './filters';

const SECTIONS: FilterSection[] = [
  {
    kind: 'choice',
    key: 'sort',
    title: 'Sort by',
    sort: true,
    default: 'az',
    options: [
      { key: 'az', label: 'Name A–Z' },
      { key: 'most', label: 'Owes most' },
    ],
  },
  {
    kind: 'choice',
    key: 'balance',
    title: 'Balance',
    default: 'all',
    options: [
      { key: 'all', label: 'All' },
      { key: 'owes', label: 'Owe money' },
    ],
  },
  {
    kind: 'choice',
    key: 'status',
    title: 'Status',
    default: 'all',
    chip: (l) => `Status: ${l}`,
    options: [
      { key: 'all', label: 'All' },
      { key: 'off', label: 'Switched off' },
    ],
  },
  { kind: 'amount', key: 'min', title: 'Owes at least', chip: (a) => `Owes ₹${a}+` },
  { kind: 'date', key: 'when', title: 'Date' },
];

describe('filters', () => {
  it('starts with nothing on', () => {
    const v = filterDefaults(SECTIONS);
    expect(v).toEqual({ sort: 'az', balance: 'all', status: 'all', min: '', when: 'any' });
    expect(activeFilterCount(SECTIONS, v)).toBe(0);
    expect(filterChips(SECTIONS, v)).toEqual([]);
  });

  it('counts filters but not the sort, and shows a chip for each', () => {
    const v = {
      ...filterDefaults(SECTIONS),
      sort: 'most',
      balance: 'owes',
      status: 'off',
      min: ' 500 ',
      when: '7d',
    };
    expect(activeFilterCount(SECTIONS, v)).toBe(4);
    expect(filterChips(SECTIONS, v)).toEqual([
      { key: 'sort', label: 'Sort: Owes most' },
      { key: 'balance', label: 'Owe money' },
      { key: 'status', label: 'Status: Switched off' },
      { key: 'min', label: 'Owes ₹500+' },
      { key: 'when', label: 'Last 7 days' },
    ]);
  });

  it('ignores an amount that is not a number', () => {
    const v = { ...filterDefaults(SECTIONS), min: 'abc' };
    expect(activeFilterCount(SECTIONS, v)).toBe(0);
    expect(amountProblem('abc')).toMatch(/rupees/);
    expect(amountProblem('500')).toBeNull();
    expect(amountProblem('')).toBeNull();
  });

  it('removes one chip, or clears all but keeps the sort', () => {
    const v = { ...filterDefaults(SECTIONS), sort: 'most', balance: 'owes', when: 'today' };
    expect(clearFilter(SECTIONS, v, 'balance')).toMatchObject({ balance: 'all', when: 'today' });
    expect(clearFilter(SECTIONS, v, 'sort')).toMatchObject({ sort: 'az' });
    expect(clearAllFilters(SECTIONS, v)).toEqual({ ...filterDefaults(SECTIONS), sort: 'most' });
  });

  it('turns date choices into India-calendar day ranges', () => {
    const today = '2026-03-03';
    expect(dateRange('any', today)).toEqual({});
    expect(dateRange('today', today)).toEqual({ from: today, to: today });
    expect(dateRange('yesterday', today)).toEqual({ from: '2026-03-02', to: '2026-03-02' });
    expect(dateRange('7d', today)).toEqual({ from: '2026-02-25', to: today });
    expect(dateRange('30d', today)).toEqual({ from: '2026-02-02', to: today });
    expect(dateRange('month', today)).toEqual({ from: '2026-03-01', to: today });
    expect(dateRange('lastMonth', today)).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(dateRange('lastMonth', '2026-01-15')).toEqual({ from: '2025-12-01', to: '2025-12-31' });
    expect(dateRange('custom:2026-02-10:2026-02-20', today)).toEqual({
      from: '2026-02-10',
      to: '2026-02-20',
    });
    expect(dateRange('custom::2026-02-20', today)).toEqual({ to: '2026-02-20' });
    expect(dateRange('custom:bad:', today)).toEqual({});
  });

  it('labels and checks chosen dates', () => {
    expect(dateLabel('custom:2026-12-01:2026-12-03')).toBe('1 Dec – 3 Dec');
    expect(dateLabel('custom:2026-12-01:2026-12-01')).toBe('1 Dec');
    expect(dateLabel('custom:2026-12-01:')).toBe('From 1 Dec');
    expect(dateLabel('custom::2026-12-03')).toBe('Up to 3 Dec');
    expect(dateLabel('30d')).toBe('Last 30 days');
    expect(customDateProblem('', '')).toMatch(/at least one/);
    expect(customDateProblem('2026-02-30', '')).toMatch(/From/);
    expect(customDateProblem('2026-12-05', '2026-12-01')).toMatch(/after/);
    expect(customDateProblem('2026-12-01', '2026-12-05')).toBeNull();
  });
});
