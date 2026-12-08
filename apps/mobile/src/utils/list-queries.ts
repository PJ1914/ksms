import { type FilterValues, dateRange } from './filters';

/**
 * Turns the filter sheet's values into API query params for the register screens. "all" (or no value) means
 * no filter, so the param is left out. Pure, so it is unit tested without React.
 */
export function choiceParam(values: FilterValues, key: string): string | undefined {
  const v = values[key];
  return v && v !== 'all' ? v : undefined;
}

/** `GET /invoices`: type, status, invoice number search and an issue-date range. */
export function invoiceQuery(values: FilterValues, q: string, today: string) {
  const range = dateRange(values.date ?? 'any', today);
  return {
    type: choiceParam(values, 'type'),
    status: choiceParam(values, 'status'),
    q: q.trim() || undefined,
    from: range.from,
    to: range.to,
  };
}

/** `GET /supplier-payments`: supplier, "paid by" method and a payment-date range. */
export function supplierPaymentQuery(values: FilterValues, today: string) {
  const range = dateRange(values.date ?? 'any', today);
  return {
    supplierId: choiceParam(values, 'supplier'),
    method: choiceParam(values, 'method'),
    from: range.from,
    to: range.to,
  };
}

/** `GET /inventory/movements`: movement type, one product (optional) and a date range. */
export function movementQuery(values: FilterValues, productId: string | undefined, today: string) {
  const range = dateRange(values.date ?? 'any', today);
  return {
    type: choiceParam(values, 'type'),
    productId: productId || undefined,
    from: range.from,
    to: range.to,
  };
}
