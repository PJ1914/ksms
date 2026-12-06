import { randomUUID } from 'node:crypto';
import {
  IntegrationApp,
  TestSchema,
  createIntegrationApp,
  createTestSchema,
  testDbUrl,
  uniquePhone,
} from './harness';

/** Medical shop: licences, medicines, batch MRP, free goods, billing, prescriptions, registers. Real PostgreSQL. */
const suite = testDbUrl() ? describe : describe.skip;
const PW = 'Str0ng-Pass!';
const iso = (monthsAhead: number) => {
  const d = new Date();
  d.setUTCMonth(d.getUTCMonth() + monthsAhead);
  return d.toISOString().slice(0, 10);
};

suite('Pharmacy (real database)', () => {
  jest.setTimeout(900_000);
  let db: TestSchema;
  let ctx: IntegrationApp;

  beforeAll(async () => {
    db = await createTestSchema();
    ctx = await createIntegrationApp(db);
  });
  afterAll(async () => {
    await ctx?.close();
    await db?.drop();
  });

  interface Shop {
    token: string;
    organizationId: string;
    branchId: string;
    profile: { organization: { businessType: string } };
  }
  const api = (shop: Pick<Shop, 'token' | 'branchId'>) => {
    const a = <T extends { set(k: string, v: string): T }>(r: T) =>
      r.set('Authorization', `Bearer ${shop.token}`).set('x-branch-id', shop.branchId);
    const b = '/api/v1';
    return {
      get: (p: string) => a(ctx.http().get(b + p)),
      post: (p: string, body: object, key: string | null = randomUUID()) => {
        const r = a(ctx.http().post(b + p));
        if (key) r.set('idempotency-key', key);
        return r.send(body);
      },
      put: (p: string, body: object) => a(ctx.http().put(b + p)).send(body),
      patch: (p: string, body: object) => a(ctx.http().patch(b + p)).send(body),
    };
  };
  const newShop = async (businessType?: string): Promise<Shop> => {
    const phone = uniquePhone();
    const res = await ctx
      .http()
      .post('/api/v1/auth/register-owner')
      .send({
        fullName: 'Owner',
        phone,
        password: PW,
        shopName: `Pharmacy ${phone}`,
        deviceUid: `device-${phone}`,
        ...(businessType ? { businessType } : {}),
      })
      .expect(201);
    const x = res.body.data;
    return {
      token: x.accessToken,
      organizationId: x.organization.id,
      branchId: x.branches[0].id,
      profile: x,
    };
  };

  let shop: Shop;
  let other: Shop;
  let medicineId: string;
  let h1Id: string;
  let stripUnitId: string;
  let tabUnitId: string;
  let supplierId: string;

  it('a medical shop signs up with the Pharmacist role and starter categories; kirana is unchanged', async () => {
    shop = await newShop('MEDICAL');
    other = await newShop();
    expect(shop.profile.organization.businessType).toBe('MEDICAL');
    expect(other.profile.organization.businessType).toBe('KIRANA');
    const roles = await api(shop).get('/roles').expect(200);
    expect(roles.body.data.map((r: { name: string }) => r.name)).toContain('Pharmacist');
    const cats = await api(shop).get('/categories').expect(200);
    expect(cats.body.data.map((c: { name: string }) => c.name)).toContain('Tablets & Capsules');
    const kiranaRoles = await api(other).get('/roles').expect(200);
    expect(kiranaRoles.body.data.map((r: { name: string }) => r.name)).not.toContain('Pharmacist');
  });

  it('licence and pharmacist are saved; another shop cannot see them', async () => {
    await api(shop)
      .post('/pharmacy/licences', { form: 'FORM_20', number: 'TS/HYD/20-123', validUntil: iso(12) })
      .expect(201);
    await api(shop)
      .post('/pharmacy/pharmacists', { name: 'Anita Rao', registrationNo: 'PCI-98765' })
      .expect(201);
    const mine = await api(shop).get('/pharmacy/licences').expect(200);
    expect(mine.body.data).toHaveLength(1);
    expect((await api(shop).get('/pharmacy/pharmacists').expect(200)).body.data[0].isDefault).toBe(
      true,
    );
    expect((await api(other).get('/pharmacy/licences').expect(200)).body.data).toHaveLength(0);
    const home = await api(shop).get('/pharmacy/home').expect(200);
    expect(home.body.data.hasLicence).toBe(true);
  });

  it('creates medicines (tablet strip of 10, and a Schedule H1 one)', async () => {
    const a = await api(shop)
      .post('/pharmacy/medicines', {
        name: 'Crocin 650',
        genericName: 'Paracetamol',
        strength: '650 mg',
        form: 'TABLET',
        packQuantity: 10,
        manufacturer: 'GSK',
        schedule: 'NONE',
      })
      .expect(201);
    medicineId = a.body.data.id;
    const b = await api(shop)
      .post('/pharmacy/medicines', {
        name: 'Alprax 0.25',
        genericName: 'Alprazolam',
        form: 'TABLET',
        packQuantity: 10,
        schedule: 'H1',
      })
      .expect(201);
    h1Id = b.body.data.id;
    const detail = await api(shop).get(`/products/${medicineId}`).expect(200);
    stripUnitId = detail.body.data.conversions.find(
      (c: { unitCode: string }) => c.unitCode === 'STRIP',
    ).unitId;
    tabUnitId = detail.body.data.conversions.find(
      (c: { unitCode: string }) => c.unitCode === 'TAB',
    ).unitId;
    expect(detail.body.data.trackBatch).toBe(true);
    expect(detail.body.data.trackExpiry).toBe(true);
    // search by salt finds the brand
    const hits = await api(shop).get('/pharmacy/search?q=paracet').expect(200);
    expect(hits.body.data.map((h: { id: string }) => h.id)).toContain(medicineId);
    // one letter already suggests: brand starts with it, or the salt starts with it
    const c = await api(shop).get('/pharmacy/search?q=c').expect(200);
    expect(c.body.data.map((h: { id: string }) => h.id)).toContain(medicineId);
    const p = await api(shop).get('/pharmacy/search?q=p').expect(200);
    expect(p.body.data.map((h: { id: string }) => h.id)).toContain(medicineId); // Paracetamol starts with p
    const z = await api(shop).get('/pharmacy/search?q=z').expect(200);
    expect(z.body.data.map((h: { id: string }) => h.id)).not.toContain(medicineId);
    // cross-tenant: another shop cannot read or change it
    await api(other)
      .put(`/pharmacy/products/${medicineId}/drug`, { genericName: 'xx' })
      .expect(404);
    expect((await api(other).get('/pharmacy/search?q=paracet').expect(200)).body.data).toHaveLength(
      0,
    );
  });

  it('Schedule X is refused until the shop switches it on', async () => {
    await api(shop)
      .post('/pharmacy/medicines', {
        name: 'XDrug',
        genericName: 'Xyz',
        form: 'TABLET',
        schedule: 'X',
      })
      .expect(422);
  });

  it('receives stock with MRP, batch, expiry and free quantity; same batch with another MRP is refused', async () => {
    const sup = await api(shop)
      .post('/suppliers', { name: 'MedPlus Wholesale', drugLicenceNumber: 'DL-WH-1' })
      .expect(201);
    supplierId = sup.body.data.id;
    const item = {
      productId: medicineId,
      unitId: stripUnitId,
      quantity: '10',
      unitCost: '30',
      mrp: '45.50',
      batchNumber: 'B001',
      expiryDate: iso(18),
      freeQuantity: '2',
    };
    const p = await api(shop)
      .post('/purchases', {
        supplierId,
        supplierInvoiceNo: 'W-77',
        receiveNow: true,
        items: [item],
      })
      .expect(201);
    // 10 paid + 2 free strips = 120 tablets, payable only for the 10
    const stock = await api(shop).get(`/inventory/balances/${medicineId}`).expect(200);
    expect(stock.body.data.quantityOnHand ?? stock.body.data.balance?.quantityOnHand).toBe(
      '120.000',
    );
    expect(p.body.data.total).toBe('300.00');
    // the supplier's free strips are stock without a bill: the books check must still agree
    const recon = (await api(shop).get('/procurement/reconciliation').expect(200)).body
      .data as Record<string, unknown>;
    for (const [name, rows] of Object.entries(recon)) {
      if (Array.isArray(rows)) expect([name, rows]).toEqual([name, []]);
    }
    const batches = await api(shop).get(`/pharmacy/products/${medicineId}/batches`).expect(200);
    expect(batches.body.data[0]).toMatchObject({
      batchNumber: 'B001',
      mrp: '45.5',
      quantityBase: '120',
    });
    // same batch, different MRP -> refused
    const bad = await api(shop)
      .post('/purchases', {
        supplierId,
        receiveNow: true,
        items: [{ ...item, mrp: '50', freeQuantity: undefined }],
      })
      .expect(422);
    expect(JSON.stringify(bad.body)).toContain('BATCH_MRP_MISMATCH');
  });

  it('a batch MRP typo can be corrected by the shop, never by another shop', async () => {
    const [b] = (await api(shop).get(`/pharmacy/products/${medicineId}/batches`).expect(200)).body
      .data;
    await api(other).patch(`/pharmacy/batches/${b.id}`, { mrp: '1' }).expect(404);
    await api(shop).patch(`/pharmacy/batches/${b.id}`, { mrp: 'abc' }).expect(400);
    await api(shop).patch(`/pharmacy/batches/${b.id}`, { mrp: '0' }).expect(400);
    await api(shop).patch(`/pharmacy/batches/${b.id}`, { mrp: '48.00' }).expect(200);
    const [after] = (await api(shop).get(`/pharmacy/products/${medicineId}/batches`).expect(200))
      .body.data;
    expect(after.mrp).toBe('48');
    // put it back so the billing tests below see the MRP they expect
    await api(shop).patch(`/pharmacy/batches/${b.id}`, { mrp: b.mrp }).expect(200);
  });

  it('bills 3 loose tablets pro-rata (rounded down) and keeps stock exact at both levels', async () => {
    const preview = await api(shop)
      .post('/sales/preview', {
        items: [{ productId: medicineId, unitId: tabUnitId, quantity: '3' }],
      })
      .expect(200);
    // 45.50 / 10 * 3 = 13.65, GST included
    expect(preview.body.data.lines[0].net).toBe('13.65');
    const sale = await api(shop)
      .post('/sales', {
        items: [{ productId: medicineId, unitId: tabUnitId, quantity: '3' }],
        payments: [{ method: 'CASH', amount: preview.body.data.total }],
      })
      .expect(201);
    const view = await api(shop).get(`/sales/${sale.body.data.id}`).expect(200);
    expect(view.body.data.total).toBe(preview.body.data.total);
    const stock = await api(shop).get(`/inventory/balances/${medicineId}`).expect(200);
    expect(stock.body.data.quantityOnHand ?? stock.body.data.balance?.quantityOnHand).toBe(
      '117.000',
    );
  });

  it('a typed price above MRP is refused', async () => {
    const res = await api(shop)
      .post('/sales', {
        items: [{ productId: medicineId, unitId: stripUnitId, quantity: '1', unitPrice: '60' }],
        payments: [{ method: 'CASH', amount: '60' }],
      })
      .expect(422);
    expect(JSON.stringify(res.body)).toContain('PRICE_ABOVE_MRP');
  });

  it('a Schedule H1 bill needs a prescription, writes both registers, and cancel adds reversals', async () => {
    const sup = supplierId;
    await api(shop)
      .post('/purchases', {
        supplierId: sup,
        receiveNow: true,
        items: [
          {
            productId: h1Id,
            unitId: (await api(shop).get(`/products/${h1Id}`)).body.data.conversions.find(
              (c: { unitCode: string }) => c.unitCode === 'STRIP',
            ).unitId,
            quantity: '5',
            unitCost: '20',
            mrp: '35',
            batchNumber: 'H1B',
            expiryDate: iso(12),
          },
        ],
      })
      .expect(201);
    const h1Tab = (await api(shop).get(`/products/${h1Id}`)).body.data.conversions.find(
      (c: { unitCode: string }) => c.unitCode === 'TAB',
    ).unitId;
    const body = {
      items: [{ productId: h1Id, unitId: h1Tab, quantity: '10' }],
      payments: [{ method: 'CASH', amount: '35' }],
    };
    const noRx = await api(shop).post('/sales', body).expect(422);
    expect(JSON.stringify(noRx.body)).toContain('PRESCRIPTION_REQUIRED');

    const sale = await api(shop)
      .post('/sales', {
        ...body,
        prescription: {
          prescriberName: 'Ravi Kumar',
          prescriberRegNo: 'TSMC-1',
          patientName: 'Sita',
          patientAddress: '12 MG Road, Hyderabad',
          prescriptionDate: new Date().toISOString().slice(0, 10),
        },
      })
      .expect(201);
    const rx = await api(shop).get('/pharmacy/registers/RX').expect(200);
    const h1 = await api(shop).get('/pharmacy/registers/H1').expect(200);
    expect(rx.body.data.entries).toHaveLength(1);
    expect(h1.body.data.entries).toHaveLength(1);
    expect(rx.body.data.entries[0]).toMatchObject({
      serial: 1,
      patientName: 'Sita',
      batchNumber: 'H1B',
    });

    await api(shop)
      .post(`/sales/${sale.body.data.id}/cancel`, { reason: 'Wrong patient' })
      .expect(200);
    const rx2 = await api(shop).get('/pharmacy/registers/RX').expect(200);
    expect(rx2.body.data.entries.map((e: { kind: string }) => e.kind)).toEqual([
      'SUPPLY',
      'REVERSAL',
    ]);
    expect(rx2.body.data.entries[1].quantity).toBe('-10');

    // append-only: the database refuses edits
    await expect(
      ctx.prisma.pharmacyRegisterEntry.updateMany({ data: { patientName: 'edited' } }),
    ).rejects.toThrow();
    // another shop sees nothing
    expect(
      (await api(other).get('/pharmacy/registers/RX').expect(200)).body.data.entries,
    ).toHaveLength(0);
  });

  it('the register PDF and expiry report work', async () => {
    const pdf = await api(shop).get('/pharmacy/registers/RX/pdf').expect(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
    const expiry = await api(shop).get('/pharmacy/reports/expiry?months=0').expect(200);
    expect(expiry.body.data.rows).toHaveLength(0);
    const gst = await api(shop).get('/pharmacy/reports/gst').expect(200);
    expect(gst.body.data.rows.length).toBeGreaterThan(0);
  });

  it('register serials stay gap-free under 20 concurrent bills', async () => {
    const h1Tab = (await api(shop).get(`/products/${h1Id}`)).body.data.conversions.find(
      (c: { unitCode: string }) => c.unitCode === 'TAB',
    ).unitId;
    const one = [{ productId: h1Id, unitId: h1Tab, quantity: '1' }];
    const quote = await api(shop).post('/sales/preview', { items: one }).expect(200);
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        api(shop)
          .post('/sales', {
            items: one,
            payments: [{ method: 'CASH', amount: quote.body.data.total }],
            prescription: {
              prescriberName: 'Dr C',
              patientName: `P${i}`,
              patientAddress: 'Somewhere',
              prescriptionDate: new Date().toISOString().slice(0, 10),
            },
          })
          .then((r) => expect([r.status, r.body.error?.code]).toEqual([201, undefined])),
      ),
    );
    const rx = await api(shop).get('/pharmacy/registers/RX?limit=500').expect(200);
    const serials: number[] = rx.body.data.entries.map((e: { serial: number }) => e.serial);
    expect(serials).toEqual(Array.from({ length: serials.length }, (_, i) => i + 1));
  });

  it('the bill preview shows each medicine line’s batch and MRP, and which medicines need a prescription', async () => {
    const h1Tab = (await api(shop).get(`/products/${h1Id}`)).body.data.conversions.find(
      (c: { unitCode: string }) => c.unitCode === 'TAB',
    ).unitId;
    const crocin = { productId: medicineId, unitId: stripUnitId, quantity: '1' };
    const both = (
      await api(shop)
        .post('/sales/preview', {
          items: [crocin, { productId: h1Id, unitId: h1Tab, quantity: '1' }],
        })
        .expect(200)
    ).body.data;
    expect(both.prescriptionRequiredFor).toEqual(['Alprax 0.25']);
    const line = both.lines.find((l: { productId: string }) => l.productId === medicineId);
    expect(line.mrp).toMatch(/^\d+\.\d{2}$/);
    expect(line.batch.batchNumber).toEqual(expect.any(String));
    expect(line.schedule).toBe('NONE');
    // an OTC medicine alone needs no prescription
    const otc = (
      await api(shop)
        .post('/sales/preview', { items: [crocin] })
        .expect(200)
    ).body.data;
    expect(otc.prescriptionRequiredFor).toEqual([]);
  });

  it('a line spanning two batches with different MRPs is split into one bill line per batch', async () => {
    const m = await api(shop)
      .post('/pharmacy/medicines', {
        name: 'Split Test',
        genericName: 'Splitol',
        form: 'TABLET',
        packQuantity: 10,
      })
      .expect(201);
    const d = (await api(shop).get(`/products/${m.body.data.id}`)).body.data;
    const strip = d.conversions.find((c: { unitCode: string }) => c.unitCode === 'STRIP').unitId;
    const tab = d.conversions.find((c: { unitCode: string }) => c.unitCode === 'TAB').unitId;
    const recv = (batch: string, mrp: string, months: number, qty: string) =>
      api(shop)
        .post('/purchases', {
          supplierId,
          receiveNow: true,
          items: [
            {
              productId: m.body.data.id,
              unitId: strip,
              quantity: qty,
              unitCost: '10',
              mrp,
              batchNumber: batch,
              expiryDate: iso(months),
            },
          ],
        })
        .expect(201);
    await recv('S-OLD', '20', 6, '1'); // sells first: 10 tablets at 2.00 each
    await recv('S-NEW', '30', 12, '5'); // then 3.00 each
    const items = [{ productId: m.body.data.id, unitId: tab, quantity: '15' }];
    const preview = await api(shop).post('/sales/preview', { items }).expect(200);
    const lines = preview.body.data.lines;
    expect(lines).toHaveLength(2);
    expect(lines.map((l: { sourceIndex: number }) => l.sourceIndex)).toEqual([0, 0]);
    expect(lines.map((l: { gross: string }) => l.gross)).toEqual(['20.00', '15.00']);
    const sale = await api(shop)
      .post('/sales', { items, payments: [{ method: 'CASH', amount: preview.body.data.total }] })
      .expect(201);
    const view = await api(shop).get(`/sales/${sale.body.data.id}`).expect(200);
    expect(view.body.data.items.map((i: { batchNumber: string }) => i.batchNumber)).toEqual([
      'S-OLD',
      'S-NEW',
    ]);
  });

  it('insights return one point per day that adds up to the revenue, and the expiry bands', async () => {
    const r = (await api(shop).get('/pharmacy/insights?days=7').expect(200)).body.data;
    expect(r.series).toHaveLength(7);
    const sum = r.series.reduce((a: number, p: { total: string }) => a + Number(p.total), 0);
    expect(Number(r.revenue)).toBeCloseTo(sum, 2);
    expect(r.bills).toBe(r.series.reduce((a: number, p: { bills: number }) => a + p.bills, 0));
    expect(r.topMedicines.length).toBeGreaterThan(0);
    expect(r.expiryBands.map((b: { band: string }) => b.band)).toEqual([
      'expired',
      'm1',
      'm3',
      'm6',
      'later',
      'none',
    ]);
    // another shop sees none of it
    const none = (await api(other).get('/pharmacy/insights?days=7').expect(200)).body.data;
    expect(Number(none.revenue)).toBe(0);
    expect(none.topMedicines).toHaveLength(0);
    await api(shop).get('/pharmacy/insights?days=5').expect(400);
  });

  it('opening stock for a medicine needs the MRP, saves the batch, and respects GST/HSN and tenant', async () => {
    const m = (
      await api(shop)
        .post('/pharmacy/medicines', {
          name: 'Opening Test 500',
          genericName: 'Testsalt',
          form: 'TABLET',
          packQuantity: 10,
          gstRatePercent: '12',
          hsnCode: '30049099',
        })
        .expect(201)
    ).body.data;
    const detail = (await api(shop).get(`/products/${m.id}`).expect(200)).body.data;
    expect(detail.gstRatePercent).toMatch(/^12/);
    expect(detail.hsnCode).toBe('30049099');
    const strip = detail.conversions.find(
      (c: { unitCode: string }) => c.unitCode === 'STRIP',
    ).unitId;
    const body = {
      productId: m.id,
      unitId: strip,
      quantity: '5',
      unitCost: '20',
      batchNumber: 'OB1',
      expiryDate: `${iso(12).slice(0, 8)}01`,
    };
    // a medicine batch without an MRP cannot be sold, so it is refused
    const noMrp = await api(shop).post('/inventory/opening-stock', body).expect(422);
    expect(noMrp.body.error.code).toBe('MRP_REQUIRED');
    await api(shop)
      .post('/inventory/opening-stock', { ...body, mrp: '30', manufacturedOn: '2026-01-01' })
      .expect(201);
    const batches = (await api(shop).get(`/pharmacy/products/${m.id}/batches`).expect(200)).body
      .data;
    expect(batches).toHaveLength(1);
    expect(batches[0].batchNumber).toBe('OB1');
    expect(Number(batches[0].mrp)).toBe(30);
    expect(Number(batches[0].quantityBase)).toBe(50);
    // another shop cannot put stock on this medicine
    await api(other)
      .post('/inventory/opening-stock', { ...body, mrp: '30' })
      .expect(404);
    // stock found later (adjustment in) also needs the MRP
    const found = {
      productId: m.id,
      unitId: strip,
      quantity: '1',
      reason: 'FOUND',
      batchNumber: 'OB2',
      expiryDate: `${iso(12).slice(0, 8)}01`,
    };
    expect(
      (await api(shop).post('/inventory/adjustments', found).expect(422)).body.error.code,
    ).toBe('MRP_REQUIRED');
    await api(shop)
      .post('/inventory/adjustments', { ...found, mrp: '31' })
      .expect(201);
    // a count correction into an existing batch keeps that batch's MRP, so none is asked for
    const ob1 = (
      await api(shop).get(`/pharmacy/products/${m.id}/batches`).expect(200)
    ).body.data.find((b: { batchNumber: string }) => b.batchNumber === 'OB1');
    await api(shop)
      .post('/inventory/adjustments', {
        productId: m.id,
        unitId: strip,
        quantity: '1',
        reason: 'COUNT_CORRECTION',
        batchId: ob1.id,
      })
      .expect(201);
    await api(shop)
      .post('/inventory/adjustments', {
        productId: m.id,
        unitId: strip,
        quantity: '-2',
        reason: 'EXPIRY',
        batchId: ob1.id,
      })
      .expect(201);
  });

  it('takes stock as strips + loose tablets priced per strip, and lists it with salt and pack', async () => {
    const m = (
      await api(shop)
        .post('/pharmacy/medicines', {
          name: 'Loosecount 250',
          genericName: 'Loosesalt',
          form: 'TABLET',
          packQuantity: 10,
          barcode: '8901234500017',
        })
        .expect(201)
    ).body.data;
    const units = (await api(shop).get(`/products/${m.id}`).expect(200)).body.data.conversions;
    const strip = units.find((c: { unitCode: string }) => c.unitCode === 'STRIP').unitId;
    const tab = units.find((c: { unitCode: string }) => c.unitCode === 'TAB').unitId;
    // 5 strips + 3 loose = 53 TAB, bought at ₹20 and MRP ₹30 for one strip
    await api(shop)
      .post('/inventory/opening-stock', {
        productId: m.id,
        unitId: tab,
        priceUnitId: strip,
        quantity: '53',
        unitCost: '20',
        mrp: '30',
        batchNumber: 'LC1',
        expiryDate: `${iso(12).slice(0, 8)}01`,
      })
      .expect(201);
    const [b] = (await api(shop).get(`/pharmacy/products/${m.id}/batches`).expect(200)).body.data;
    expect(Number(b.quantityBase)).toBe(53);
    expect(Number(b.mrp)).toBe(30);
    const bal = (await api(shop).get(`/inventory/balances/${m.id}`).expect(200)).body.data;
    // ₹20 a strip of 10 is ₹2 a tablet
    expect(Number(bal.averageCost)).toBe(2);
    // a price unit the medicine does not have is refused
    await api(shop)
      .post('/inventory/adjustments', {
        productId: m.id,
        unitId: tab,
        priceUnitId: '00000000-0000-4000-8000-000000000000',
        quantity: '1',
        reason: 'FOUND',
        batchId: b.id,
      })
      .expect(422);

    // the stock list finds it by salt and by barcode, with its strip size for "5 STRIP + 3 TAB"
    for (const q of ['loosesalt', '8901234500017']) {
      const rows = (await api(shop).get(`/inventory/balances?q=${q}`).expect(200)).body.data;
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        productId: m.id,
        genericName: 'Loosesalt',
        pack: { code: 'STRIP', factorToBase: '10' },
      });
      expect(Number(rows[0].quantityOnHand)).toBe(53);
    }
    // another shop's list does not find it
    expect(
      (await api(other).get('/inventory/balances?q=loosesalt').expect(200)).body.data,
    ).toHaveLength(0);
  });

  it('imports a pasted list: skips names that exist, reports bad rows, and is per shop', async () => {
    const rows = [
      { name: 'Import Alpha 100', genericName: 'Alphasalt', form: 'TABLET', packQuantity: 15 },
      { name: 'import alpha 100', genericName: 'Alphasalt', form: 'TABLET' },
      { name: 'Import Beta Syrup', genericName: 'Betasalt', form: 'SYRUP', gstRatePercent: '12' },
      { name: 'Crocin 650', genericName: 'Paracetamol', form: 'TABLET' },
      { name: 'Import Gamma X', genericName: 'Gammasalt', form: 'TABLET', schedule: 'X' },
    ];
    const r = (await api(shop).post('/pharmacy/medicines/import', { rows }).expect(201)).body.data;
    expect(r.created).toBe(2);
    expect(r.skipped.map((x: { row: number }) => x.row)).toEqual([2, 4]);
    // Schedule X is off for this shop, so that row fails but does not stop the others
    expect(r.failed.map((x: { row: number }) => x.row)).toEqual([5]);
    const again = (await api(shop).post('/pharmacy/medicines/import', { rows }).expect(201)).body
      .data;
    expect(again.created).toBe(0);
    // another shop has none of them, so the same list is created there
    const there = (
      await api(other)
        .post('/pharmacy/medicines/import', { rows: [rows[0]] })
        .expect(201)
    ).body.data;
    expect(there.created).toBe(1);
    await api(shop).post('/pharmacy/medicines/import', { rows: [] }).expect(400);
  });
});
