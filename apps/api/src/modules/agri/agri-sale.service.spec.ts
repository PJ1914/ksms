import Decimal from 'decimal.js';
import { AgriSaleService } from './agri-sale.service';

type Row = {
  productId: string;
  kind: string;
  composition: string | null;
  manufacturer: string | null;
  isSubsidised: boolean;
};

/** A tiny stand-in for the transaction: only the one table agri reads. */
const dbWith = (rows: Row[]) => ({ productAgriDetails: { findMany: async () => rows } }) as never;

const urea: Row = {
  productId: 'urea',
  kind: 'FERTILIZER',
  composition: 'Urea 46% N',
  manufacturer: 'IFFCO',
  isSubsidised: true,
};
const npk: Row = { ...urea, productId: 'npk', composition: 'NPK 10:26:26', isSubsidised: false };
const pest: Row = {
  productId: 'pest',
  kind: 'PESTICIDE',
  composition: 'Chlorpyrifos 20% EC',
  manufacturer: 'Dhanuka',
  isSubsidised: false,
};

const settings = (agri: object = {}) => ({ businessType: 'AGRI', agri });
const org = (agri: object = {}) => ({ id: 'org-1', settings: settings(agri) });
const farmer = { id: 'c1', village: 'Rampur' };
const paid = new Decimal(0);

const run = (
  rows: Row[],
  bill: Partial<Parameters<AgriSaleService['prepare']>[2]> = {},
  agri: object = {},
) =>
  new AgriSaleService().prepare(dbWith(rows), org(agri), {
    productIds: rows.map((r) => r.productId),
    customer: farmer,
    credit: paid,
    ...bill,
  });

const fails = async (p: Promise<unknown>, code: string) => {
  await expect(p).rejects.toMatchObject({ code });
};

describe('AgriSaleService.prepare', () => {
  it('returns the details to freeze on each line', async () => {
    const r = await run([npk]);
    expect(r.info.get('npk')).toMatchObject({ composition: 'NPK 10:26:26', manufacturer: 'IFFCO' });
    expect(r.posReceiptNo).toBeNull();
    expect(r.harvestDueDate).toBeNull();
    expect(r.village).toBe('Rampur');
  });

  it('keeps a PoS receipt number in upper case', async () => {
    expect((await run([urea], { posReceiptNo: ' ps/2026/0042 ' })).posReceiptNo).toBe(
      'PS/2026/0042',
    );
  });

  it('never accepts an Aadhaar number as a PoS receipt', async () => {
    await fails(run([urea], { posReceiptNo: '1234 5678 9012' }), 'AADHAAR_NOT_ALLOWED');
    await fails(run([urea], { posReceiptNo: '123456789012' }), 'AADHAAR_NOT_ALLOWED');
  });

  it('refuses an odd receipt number', async () => {
    await fails(run([urea], { posReceiptNo: 'a!' }), 'POS_RECEIPT_INVALID');
  });

  it('asks for the PoS receipt on subsidised fertilizer only when the shop requires it', async () => {
    await fails(run([urea], {}, { requirePosReceipt: true }), 'POS_RECEIPT_REQUIRED');
    await expect(run([urea], {}, { requirePosReceipt: false })).resolves.toBeDefined();
    await expect(run([npk], {}, { requirePosReceipt: true })).resolves.toBeDefined();
    await expect(
      run([urea], { posReceiptNo: 'PS-1' }, { requirePosReceipt: true }),
    ).resolves.toMatchObject({ posReceiptNo: 'PS-1' });
  });

  it('needs a named farmer with a village for subsidised fertilizer and pesticide', async () => {
    await fails(run([urea], { customer: null }), 'FARMER_REQUIRED');
    await fails(run([pest], { customer: null }), 'FARMER_REQUIRED');
    await fails(run([pest], { customer: { id: 'c1', village: null } }), 'FARMER_VILLAGE_REQUIRED');
    await fails(run([pest], { customer: { id: 'c1', village: '  ' } }), 'FARMER_VILLAGE_REQUIRED');
  });

  it('lets a plain bill go to a walk-in customer, and the shop can switch the farmer rule off', async () => {
    await expect(run([npk], { customer: null })).resolves.toBeDefined();
    await expect(run([urea], { customer: null }, { requireFarmer: false })).resolves.toBeDefined();
  });

  it('sets no due date for a fully paid bill', async () => {
    expect((await run([npk], { harvestDueDate: '2099-01-01' })).harvestDueDate).toBeNull();
  });

  it('keeps a typed harvest due date on a credit bill and refuses one in the past', async () => {
    const credit = new Decimal(500);
    const r = await run([npk], { credit, harvestDueDate: '2099-10-31' });
    expect(r.harvestDueDate?.toISOString().slice(0, 10)).toBe('2099-10-31');
    await fails(run([npk], { credit, harvestDueDate: '2020-01-01' }), 'DUE_DATE_IN_PAST');
  });

  it('defaults the due date of a credit bill to the end of a season', async () => {
    const r = await run([npk], { credit: new Decimal(500) });
    expect(r.harvestDueDate).toBeInstanceOf(Date);
    expect(r.harvestDueDate!.getTime()).toBeGreaterThan(Date.now() - 86_400_000);
  });

  it('does nothing for products that are not agri products', async () => {
    const r = await run([], { productIds: ['x'] });
    expect(r.info.size).toBe(0);
  });
});
