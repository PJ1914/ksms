import type { CartLine } from './cart';

/**
 * The cart lives in sessionStorage so a refresh keeps it. It holds no token: `scope` is the shop and table name
 * shown on the page, so a cart from another table is not reused. Everything is wrapped in try/catch because
 * private browsing can refuse storage; the page then simply starts with an empty cart.
 */
const KEY = 'ksms.cart';

export interface Saved {
  scope: string;
  lines: CartLine[];
  /** The Idempotency-Key of the order being placed; cleared whenever the cart changes. */
  key: string | null;
  name: string;
}

export function load(scope: string): Saved {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as Saved;
      if (s.scope === scope && Array.isArray(s.lines)) return s;
    }
  } catch {
    // storage unavailable: start empty
  }
  return { scope, lines: [], key: null, name: '' };
}

export function save(s: Saved): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // storage unavailable: the cart just will not survive a refresh
  }
}

export function clear(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // nothing to do
  }
}
