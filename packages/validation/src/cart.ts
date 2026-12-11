import Decimal from 'decimal.js';
import { moneyString, quantityString } from './decimal';
import { isRealDate } from './forms';

/**
 * The counter's cart and everything the app sends to checkout. Pure functions (no screen code) so the rules are
 * unit-tested here and the API tests drive the real server with the SAME builders the phone uses.
 *
 * The cart holds only what the cashier typed. Prices, discounts' effect, rounding, tax and stock are decided by the
 * server (the preview and checkout endpoints use the same code); the app never works out money itself.
 */

export interface CartLine {
  /** Stable id of this line in the cart (for editing and removing). */
  key: string;
  productId: string;
  name: string;
  unitId: string;
  unitCode: string;
  /** Decimal string in the selling unit, e.g. "1.5". */
  quantity: string;
  /** Rupees off this line, "" for none. */
  discount: string;
  /** A price typed at the counter instead of the catalogue price, "" for none (needs permission). */
  unitPrice: string;
  /** Medicines: the batch chosen at the counter (none = the one that expires first). */
  batchId?: string;
  /** Medicines: how the chosen batch reads on screen, e.g. "B2611 · exp 07/2027". */
  batchLabel?: string;
}

/** Medicines on schedule C, H, H1 or X: the doctor and patient, written to the registers with the bill. */
export interface CartPrescription {
  prescriberName: string;
  prescriberRegNo: string;
  patientName: string;
  patientAddress: string;
  /** YYYY-MM-DD */
  prescriptionDate: string;
}

export interface Cart {
  customerId: string | null;
  customerName: string | null;
  /** Rupees off the whole bill, "" for none. */
  billDiscount: string;
  /** The held bill this cart was resumed from (closed at checkout). */
  heldBillId: string | null;
  lines: CartLine[];
  /** Medical shops: the prescription for this bill (null until it is filled in). */
  prescription?: CartPrescription | null;
  /** Agri shops: the government PoS receipt number for subsidised fertilizer ("" for none). */
  posReceiptNo?: string;
  /** Agri shops: when the credit on this bill is due, YYYY-MM-DD ("" = the end of the season). */
  harvestDueDate?: string;
}

export const emptyCart = (): Cart => ({
  customerId: null,
  customerName: null,
  billDiscount: '',
  heldBillId: null,
  lines: [],
});

export const cartIsEmpty = (cart: Cart): boolean => cart.lines.length === 0;

type NewLine = Pick<CartLine, 'productId' | 'name' | 'unitId' | 'unitCode' | 'quantity'> &
  Partial<Pick<CartLine, 'discount' | 'unitPrice' | 'batchId' | 'batchLabel'>>;

/** Adds an item. The same product in the same unit (with no special price or discount) is added to its line. */
export function addToCart(cart: Cart, line: NewLine, newKey: () => string): Cart {
  const discount = line.discount ?? '';
  const unitPrice = line.unitPrice ?? '';
  const same = cart.lines.find(
    (l) =>
      l.productId === line.productId &&
      l.unitId === line.unitId &&
      l.unitPrice === unitPrice &&
      (l.batchId ?? '') === (line.batchId ?? '') &&
      l.discount === '' &&
      discount === '',
  );
  if (
    same &&
    quantityString.safeParse(same.quantity).success &&
    quantityString.safeParse(line.quantity).success
  ) {
    return updateLine(cart, same.key, {
      quantity: new Decimal(same.quantity).plus(line.quantity).toFixed(),
    });
  }
  return {
    ...cart,
    lines: [...cart.lines, { ...line, key: newKey(), discount, unitPrice }],
  };
}

export const setPrescription = (cart: Cart, prescription: CartPrescription | null): Cart => ({
  ...cart,
  prescription,
});

/** Agri shops: the PoS receipt number and the harvest due date of the credit. */
export const setAgriInfo = (
  cart: Cart,
  info: { posReceiptNo?: string; harvestDueDate?: string },
): Cart => ({
  ...cart,
  ...(info.posReceiptNo !== undefined ? { posReceiptNo: info.posReceiptNo } : {}),
  ...(info.harvestDueDate !== undefined ? { harvestDueDate: info.harvestDueDate } : {}),
});

/** A message when the typed harvest due date is not a real, future-or-today date, else null. */
export function harvestDateProblem(value: string | undefined, today: string): string | null {
  const v = (value ?? '').trim();
  if (!v) return null;
  if (!isRealDate(v)) return 'Enter the due date as YYYY-MM-DD.';
  if (v < today) return 'The harvest due date cannot be in the past.';
  return null;
}

/** A message when the prescription is not complete enough to bill, else null. */
export function prescriptionProblem(
  rx: CartPrescription | null | undefined,
  today: string,
): string | null {
  if (!rx) return 'Add the prescription: doctor, patient name and address.';
  if (rx.prescriberName.trim().length < 2) return "Enter the doctor's name.";
  if (rx.patientName.trim().length < 2) return "Enter the patient's name.";
  if (rx.patientAddress.trim().length < 3) return "Enter the patient's address.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rx.prescriptionDate.trim()))
    return 'Enter the prescription date as YYYY-MM-DD.';
  if (rx.prescriptionDate.trim() > today) return 'The prescription date cannot be in the future.';
  return null;
}

export function updateLine(
  cart: Cart,
  key: string,
  patch: Partial<Pick<CartLine, 'quantity' | 'discount' | 'unitPrice'>>,
): Cart {
  return { ...cart, lines: cart.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) };
}

export const removeLine = (cart: Cart, key: string): Cart => ({
  ...cart,
  lines: cart.lines.filter((l) => l.key !== key),
});

export const setCustomer = (cart: Cart, id: string | null, name: string | null): Cart => ({
  ...cart,
  customerId: id,
  customerName: id ? name : null,
});

export const setBillDiscount = (cart: Cart, value: string): Cart => ({
  ...cart,
  billDiscount: value,
});

/** A message for the first thing wrong with what was typed, or null when the cart can be priced. */
export function validateCart(cart: Cart): string | null {
  if (cart.lines.length === 0) return 'Add at least one item.';
  for (const l of cart.lines) {
    if (
      !quantityString.safeParse(l.quantity.trim()).success ||
      new Decimal(l.quantity.trim()).lte(0)
    ) {
      return `Enter a quantity for ${l.name} (up to 3 decimals).`;
    }
    if (l.discount.trim() !== '' && !moneyString.safeParse(l.discount.trim()).success) {
      return `Enter the discount for ${l.name} in rupees, like 5 or 5.50.`;
    }
    if (l.unitPrice.trim() !== '' && !moneyString.safeParse(l.unitPrice.trim()).success) {
      return `Enter the price for ${l.name} in rupees, like 52 or 52.50.`;
    }
  }
  if (cart.billDiscount.trim() !== '' && !moneyString.safeParse(cart.billDiscount.trim()).success) {
    return 'Enter the bill discount in rupees, like 10 or 10.50.';
  }
  return null;
}

// ---------------------------------------------------------------- what is sent to the server

export interface SaleItemBody {
  productId: string;
  unitId: string;
  quantity: string;
  discount?: string;
  unitPrice?: string;
  batchId?: string;
}

export interface PaymentEntry {
  method: 'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER' | 'OTHER';
  amount: string;
  referenceNo?: string;
}

function itemsOf(cart: Cart): SaleItemBody[] {
  return cart.lines.map((l) => ({
    productId: l.productId,
    unitId: l.unitId,
    quantity: l.quantity.trim(),
    ...(l.discount.trim() ? { discount: l.discount.trim() } : {}),
    ...(l.unitPrice.trim() ? { unitPrice: l.unitPrice.trim() } : {}),
    ...(l.batchId ? { batchId: l.batchId } : {}),
  }));
}

function prescriptionOf(cart: Cart) {
  const rx = cart.prescription;
  if (!rx) return {};
  return {
    prescription: {
      prescriberName: rx.prescriberName.trim(),
      ...(rx.prescriberRegNo.trim() ? { prescriberRegNo: rx.prescriberRegNo.trim() } : {}),
      patientName: rx.patientName.trim(),
      patientAddress: rx.patientAddress.trim(),
      prescriptionDate: rx.prescriptionDate.trim(),
    },
  };
}

/** Body of POST /sales/preview. */
export function previewBody(cart: Cart, payments: PaymentEntry[] = []) {
  return {
    ...(cart.customerId ? { customerId: cart.customerId } : {}),
    items: itemsOf(cart),
    ...(cart.billDiscount.trim() ? { billDiscount: cart.billDiscount.trim() } : {}),
    ...(payments.length ? { payments: cleanPayments(payments) } : {}),
  };
}

/** Body of POST /sales (checkout). Payments are what was received now; the rest goes on the customer's account. */
export function saleBody(cart: Cart, payments: PaymentEntry[], overrideCreditLimit = false) {
  return {
    ...(cart.customerId ? { customerId: cart.customerId } : {}),
    items: itemsOf(cart),
    ...(cart.billDiscount.trim() ? { billDiscount: cart.billDiscount.trim() } : {}),
    payments: cleanPayments(payments),
    ...(overrideCreditLimit ? { overrideCreditLimit: true } : {}),
    ...(cart.heldBillId ? { heldBillId: cart.heldBillId } : {}),
    ...prescriptionOf(cart),
    ...(cart.posReceiptNo?.trim() ? { posReceiptNo: cart.posReceiptNo.trim() } : {}),
    ...(cart.harvestDueDate?.trim() ? { harvestDueDate: cart.harvestDueDate.trim() } : {}),
  };
}

function cleanPayments(payments: PaymentEntry[]) {
  return payments
    .filter((p) => p.amount.trim() !== '' && new Decimal(p.amount.trim()).gt(0))
    .map((p) => ({
      method: p.method,
      amount: p.amount.trim(),
      ...(p.referenceNo?.trim() ? { referenceNo: p.referenceNo.trim() } : {}),
    }));
}

/** A message when a typed payment is not a valid amount, else null. */
export function validatePayments(payments: PaymentEntry[]): string | null {
  for (const p of payments) {
    const a = p.amount.trim();
    if (a !== '' && !moneyString.safeParse(a).success)
      return 'Enter payment amounts in rupees, like 100 or 100.50.';
  }
  return null;
}

/** What is still unpaid after the payments: `total - sum(payments)`, never below zero, as a 2-decimal string. */
export function amountLeft(total: string, payments: PaymentEntry[]): string {
  const paid = payments.reduce((a, p) => {
    const x = p.amount.trim();
    return a.plus(moneyString.safeParse(x).success ? new Decimal(x) : 0);
  }, new Decimal(0));
  return Decimal.max(new Decimal(total).minus(paid), 0).toFixed(2);
}

// ---------------------------------------------------------------- double-tap protection

/** The same JSON with its keys in a fixed order, so equal requests give equal text. */
export function fingerprint(body: unknown): string {
  const sort = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(sort)
      : v && typeof v === 'object'
        ? Object.fromEntries(
            Object.entries(v as Record<string, unknown>)
              .sort(([a], [b]) => (a < b ? -1 : 1))
              .map(([k, x]) => [k, sort(x)]),
          )
        : v;
  return JSON.stringify(sort(body));
}

export interface IdempotencyHandle {
  key: string;
  fingerprint: string;
}

/**
 * The Idempotency-Key for a request. The SAME key is reused while the request is unchanged (a retry after a bad
 * signal must not sell twice), and a NEW key is made as soon as anything in it changed (the server refuses one key
 * with two different bodies).
 */
export function idempotencyFor(
  previous: IdempotencyHandle | null,
  body: unknown,
  newKey: () => string,
): IdempotencyHandle {
  const fp = fingerprint(body);
  return previous && previous.fingerprint === fp ? previous : { key: newKey(), fingerprint: fp };
}

// ---------------------------------------------------------------- held bills

/** Reads a parked cart back, refusing anything that is not a cart (a held bill is just stored JSON). */
export function parseHeldCart(payload: unknown): Cart | null {
  if (!payload || typeof payload !== 'object') return null;
  const p = payload as Partial<Cart>;
  if (!Array.isArray(p.lines)) return null;
  const lines: CartLine[] = [];
  for (const raw of p.lines) {
    const l = raw as Partial<CartLine>;
    if (
      typeof l?.key !== 'string' ||
      typeof l.productId !== 'string' ||
      typeof l.unitId !== 'string' ||
      typeof l.quantity !== 'string'
    ) {
      return null;
    }
    lines.push({
      key: l.key,
      productId: l.productId,
      name: String(l.name ?? ''),
      unitId: l.unitId,
      unitCode: String(l.unitCode ?? ''),
      quantity: l.quantity,
      discount: typeof l.discount === 'string' ? l.discount : '',
      unitPrice: typeof l.unitPrice === 'string' ? l.unitPrice : '',
      ...(typeof l.batchId === 'string' ? { batchId: l.batchId } : {}),
      ...(typeof l.batchLabel === 'string' ? { batchLabel: l.batchLabel } : {}),
    });
  }
  return {
    customerId: typeof p.customerId === 'string' ? p.customerId : null,
    customerName: typeof p.customerName === 'string' ? p.customerName : null,
    billDiscount: typeof p.billDiscount === 'string' ? p.billDiscount : '',
    heldBillId: null,
    lines,
    prescription: parsePrescription(p.prescription),
    ...(typeof p.posReceiptNo === 'string' ? { posReceiptNo: p.posReceiptNo } : {}),
    ...(typeof p.harvestDueDate === 'string' ? { harvestDueDate: p.harvestDueDate } : {}),
  };
}

function parsePrescription(raw: unknown): CartPrescription | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const str = (k: string) => (typeof r[k] === 'string' ? (r[k] as string) : '');
  return {
    prescriberName: str('prescriberName'),
    prescriberRegNo: str('prescriberRegNo'),
    patientName: str('patientName'),
    patientAddress: str('patientAddress'),
    prescriptionDate: str('prescriptionDate'),
  };
}
