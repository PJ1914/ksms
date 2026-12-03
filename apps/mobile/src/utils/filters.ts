import { isRealDate, moneyString } from '@ksms/validation';

/**
 * Filters for list screens, in the style of a shopping or files app: one "Filters" button opens a sheet with every
 * option, Apply runs them, and each active choice shows as a chip that can be removed with one tap.
 *
 * A screen describes its filters as sections; values are plain strings keyed by section, so they are easy to
 * compare, show as chips, and turn into a query. These helpers hold no React and are unit tested.
 */
export interface FilterOption {
  key: string;
  label: string;
}

export type FilterSection =
  | {
      kind: 'choice';
      key: string;
      title: string;
      options: readonly FilterOption[];
      /** The value meaning "no filter" (for a sort: the normal order). */
      default: string;
      /** A sort order: shown first, not counted as a filter, and kept by "Clear all". */
      sort?: boolean;
      /** Chip text for a chosen option, when the option label alone would be unclear. */
      chip?: (label: string) => string;
    }
  | {
      /** Several options can be on at once; the value is the chosen keys joined by commas ("" = none = everything). */
      kind: 'multi';
      key: string;
      title: string;
      options: readonly FilterOption[];
      /** Word for the chip when three or more are chosen: "3 categories". */
      noun?: string;
    }
  | { kind: 'date'; key: string; title: string }
  | {
      kind: 'amount';
      key: string;
      title: string;
      placeholder?: string;
      chip?: (amount: string) => string;
    };

export type FilterValues = Record<string, string>;

/** Date choices offered for every date filter. A custom range is stored as "custom:FROM:TO". */
export const DATE_PRESETS: readonly FilterOption[] = [
  { key: 'any', label: 'Any time' },
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: '7d', label: 'Last 7 days' },
  { key: '30d', label: 'Last 30 days' },
  { key: 'month', label: 'This month' },
  { key: 'lastMonth', label: 'Last month' },
  { key: 'custom', label: 'Choose dates' },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function defaultOf(s: FilterSection): string {
  return s.kind === 'choice' ? s.default : s.kind === 'date' ? 'any' : '';
}

/** The chosen keys of a multi filter value. */
export function multiKeys(value: string | undefined): string[] {
  return (value ?? '').split(',').filter(Boolean);
}

/** Add or remove one key from a multi filter value. */
export function toggleMulti(value: string | undefined, key: string): string {
  const keys = multiKeys(value);
  return (keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key]).join(',');
}

export function filterDefaults(sections: readonly FilterSection[]): FilterValues {
  return Object.fromEntries(sections.map((s) => [s.key, defaultOf(s)]));
}

const valueOf = (s: FilterSection, values: FilterValues) => values[s.key] ?? defaultOf(s);

function isSet(s: FilterSection, values: FilterValues): boolean {
  const v = valueOf(s, values);
  if (s.kind === 'amount') return v.trim() !== '' && moneyString.safeParse(v.trim()).success;
  return v !== defaultOf(s);
}

/** How many filters are on (sort orders are not filters). */
export function activeFilterCount(
  sections: readonly FilterSection[],
  values: FilterValues,
): number {
  return sections.filter((s) => !(s.kind === 'choice' && s.sort) && isSet(s, values)).length;
}

const shortDay = (iso: string) =>
  `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;

/** Chip text for a date value: "Last 7 days", or "1 Dec – 3 Dec" for chosen dates. */
export function dateLabel(value: string): string {
  if (value.startsWith('custom:')) {
    const [, from, to] = value.split(':');
    if (from && to) return from === to ? shortDay(from) : `${shortDay(from)} – ${shortDay(to)}`;
    if (from) return `From ${shortDay(from)}`;
    if (to) return `Up to ${shortDay(to)}`;
  }
  return DATE_PRESETS.find((p) => p.key === value)?.label ?? 'Any time';
}

export interface FilterChip {
  key: string;
  label: string;
}

/** One chip per active filter (and one for a sort that is not the normal order), in section order. */
export function filterChips(
  sections: readonly FilterSection[],
  values: FilterValues,
): FilterChip[] {
  const chips: FilterChip[] = [];
  for (const s of sections) {
    if (!isSet(s, values)) continue;
    const v = valueOf(s, values);
    if (s.kind === 'choice') {
      const label = s.options.find((o) => o.key === v)?.label ?? v;
      chips.push({ key: s.key, label: s.sort ? `Sort: ${label}` : s.chip ? s.chip(label) : label });
    } else if (s.kind === 'multi') {
      const labels = multiKeys(v).map((k) => s.options.find((o) => o.key === k)?.label ?? k);
      chips.push({
        key: s.key,
        label: labels.length <= 2 ? labels.join(' + ') : `${labels.length} ${s.noun ?? 'selected'}`,
      });
    } else if (s.kind === 'date') {
      chips.push({ key: s.key, label: dateLabel(v) });
    } else {
      chips.push({ key: s.key, label: s.chip ? s.chip(v.trim()) : `${s.title}: ₹${v.trim()}` });
    }
  }
  return chips;
}

/** Remove one filter (back to its "no filter" value). */
export function clearFilter(
  sections: readonly FilterSection[],
  values: FilterValues,
  key: string,
): FilterValues {
  const s = sections.find((x) => x.key === key);
  return s ? { ...values, [key]: defaultOf(s) } : values;
}

/** "Clear all": every filter back to "no filter". The sort order is kept, as shopping apps do. */
export function clearAllFilters(
  sections: readonly FilterSection[],
  values: FilterValues,
): FilterValues {
  const next = { ...values };
  for (const s of sections) if (!(s.kind === 'choice' && s.sort)) next[s.key] = defaultOf(s);
  return next;
}

function addDays(iso: string, days: number): string {
  const t = new Date(`${iso}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + days);
  return t.toISOString().slice(0, 10);
}

/** The from/to days (India calendar, inclusive) for a date value; empty for "Any time". */
export function dateRange(value: string, today: string): { from?: string; to?: string } {
  switch (value) {
    case 'today':
      return { from: today, to: today };
    case 'yesterday': {
      const y = addDays(today, -1);
      return { from: y, to: y };
    }
    case '7d':
      return { from: addDays(today, -6), to: today };
    case '30d':
      return { from: addDays(today, -29), to: today };
    case 'month':
      return { from: `${today.slice(0, 7)}-01`, to: today };
    case 'lastMonth': {
      const firstOfThis = `${today.slice(0, 7)}-01`;
      const lastOfPrev = addDays(firstOfThis, -1);
      return { from: `${lastOfPrev.slice(0, 7)}-01`, to: lastOfPrev };
    }
    default:
      if (value.startsWith('custom:')) {
        const [, from, to] = value.split(':');
        return {
          ...(from && isRealDate(from) ? { from } : {}),
          ...(to && isRealDate(to) ? { to } : {}),
        };
      }
      return {};
  }
}

/** A problem with a typed date range, or null. Used before Apply. */
export function customDateProblem(from: string, to: string): string | null {
  const f = from.trim();
  const t = to.trim();
  if (!f && !t) return 'Enter at least one date, like 2026-12-01.';
  if (f && !isRealDate(f)) return 'Enter the "From" date as YYYY-MM-DD, like 2026-12-01.';
  if (t && !isRealDate(t)) return 'Enter the "To" date as YYYY-MM-DD, like 2026-12-31.';
  if (f && t && f > t) return 'The "From" date is after the "To" date.';
  return null;
}

/** A problem with a typed amount, or null. */
export function amountProblem(value: string): string | null {
  const v = value.trim();
  if (!v || moneyString.safeParse(v).success) return null;
  return 'Enter an amount in rupees, like 500.';
}
