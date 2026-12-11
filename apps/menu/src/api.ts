/** The public ordering API (docs/architecture/ORDERING.md). No login; the token in the address is the only key. */
const BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
export const ONLINE_PAY = import.meta.env.VITE_ONLINE_PAY === 'true';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code?: string,
    readonly details?: { productId?: string },
  ) {
    super(code ?? `HTTP ${status}`);
  }
}
/** The phone is offline, or the server did not answer in time. */
export class OfflineError extends Error {}

export interface MenuOption {
  unitId: string;
  label: string;
  price: string;
}
export interface MenuItem {
  id: string;
  name: string;
  veg: boolean;
  available: boolean;
  options: MenuOption[];
}
export interface Menu {
  shopName: string;
  table: string;
  open: boolean;
  groups: { name: string; items: MenuItem[] }[];
}
export interface Placed {
  orderNumber: number;
  statusToken: string;
  total: string;
  state: string;
}
export interface OrderStatus {
  orderNumber: number;
  table: string;
  state: string;
  paymentState: string;
  payMode: string;
  total: string;
  items: {
    name: string;
    option: string | null;
    quantity: number;
    lineTotal: string;
    note: string | null;
  }[];
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15_000);
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { ...init, signal: ctl.signal, credentials: 'omit' });
  } catch {
    throw new OfflineError();
  } finally {
    clearTimeout(timer);
  }
  const body = (await res.json().catch(() => null)) as {
    data?: T;
    error?: { code?: string; details?: { productId?: string } };
  } | null;
  if (!res.ok) throw new ApiError(res.status, body?.error?.code, body?.error?.details);
  return body?.data as T;
}

export const getMenu = (tableToken: string) =>
  call<Menu>(`/public/menu/${encodeURIComponent(tableToken)}`);

export const getStatus = (statusToken: string) =>
  call<OrderStatus>(`/public/orders/${encodeURIComponent(statusToken)}`);

export const placeOrder = (
  tableToken: string,
  key: string,
  body: {
    payMode: 'COUNTER' | 'ONLINE';
    name?: string;
    items: { productId: string; unitId: string; quantity: string; note?: string }[];
  },
) =>
  call<Placed>(`/public/orders/${encodeURIComponent(tableToken)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify(body),
  });

export function newKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
