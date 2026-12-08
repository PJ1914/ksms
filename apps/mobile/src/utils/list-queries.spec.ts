import { choiceParam, invoiceQuery, movementQuery, supplierPaymentQuery } from './list-queries';

const today = '2026-03-03';

describe('choiceParam', () => {
  it('leaves out "all" and empty values', () => {
    expect(choiceParam({ type: 'all' }, 'type')).toBeUndefined();
    expect(choiceParam({}, 'type')).toBeUndefined();
    expect(choiceParam({ type: '' }, 'type')).toBeUndefined();
    expect(choiceParam({ type: 'GST' }, 'type')).toBe('GST');
  });
});

describe('invoiceQuery', () => {
  it('sends nothing when no filter is on', () => {
    expect(invoiceQuery({ date: 'any', type: 'all', status: 'all' }, '  ', today)).toEqual({
      type: undefined,
      status: undefined,
      q: undefined,
      from: undefined,
      to: undefined,
    });
  });

  it('maps type, status, number search and a date range', () => {
    expect(
      invoiceQuery({ date: 'month', type: 'GST', status: 'CANCELLED' }, ' INV-12 ', today),
    ).toEqual({
      type: 'GST',
      status: 'CANCELLED',
      q: 'INV-12',
      from: '2026-03-01',
      to: today,
    });
  });

  it('supports a custom range', () => {
    const r = invoiceQuery({ date: 'custom:2026-02-10:2026-02-20' }, '', today);
    expect(r.from).toBe('2026-02-10');
    expect(r.to).toBe('2026-02-20');
  });
});

describe('supplierPaymentQuery', () => {
  it('maps supplier, paid-by and dates, and drops "all"', () => {
    expect(supplierPaymentQuery({ date: 'any', supplier: 'all', method: 'all' }, today)).toEqual({
      supplierId: undefined,
      method: undefined,
      from: undefined,
      to: undefined,
    });
    expect(
      supplierPaymentQuery({ date: 'today', supplier: 'sup-1', method: 'UPI' }, today),
    ).toEqual({ supplierId: 'sup-1', method: 'UPI', from: today, to: today });
  });
});

describe('movementQuery', () => {
  it('maps type, product and dates', () => {
    expect(movementQuery({ date: 'any', type: 'all' }, undefined, today)).toEqual({
      type: undefined,
      productId: undefined,
      from: undefined,
      to: undefined,
    });
    expect(movementQuery({ date: 'yesterday', type: 'DAMAGE' }, 'p-1', today)).toEqual({
      type: 'DAMAGE',
      productId: 'p-1',
      from: '2026-03-02',
      to: '2026-03-02',
    });
    expect(movementQuery({}, '', today).productId).toBeUndefined();
  });
});
