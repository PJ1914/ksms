import { randomUUID } from 'node:crypto';
import {
  IntegrationApp,
  TestSchema,
  createIntegrationApp,
  createTestSchema,
  testDbUrl,
  uniquePhone,
} from './harness';

/** Agri shop: a credit sale to a farmer, and proof that a second shop can neither read nor change it. */
const suite = testDbUrl() ? describe : describe.skip;
const PW = 'Str0ng-Pass!';
const today = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

suite('Agri shop (real database)', () => {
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
    branchId: string;
  }
  const api = (shop: Shop) => {
    const a = <T extends { set(k: string, v: string): T }>(r: T) =>
      r.set('Authorization', `Bearer ${shop.token}`).set('x-branch-id', shop.branchId);
    const b = '/api/v1';
    return {
      get: (p: string) => a(ctx.http().get(b + p)),
      post: (p: string, body: object) =>
        a(ctx.http().post(b + p))
          .set('idempotency-key', randomUUID())
          .send(body),
      put: (p: string, body: object) => a(ctx.http().put(b + p)).send(body),
      patch: (p: string, body: object) => a(ctx.http().patch(b + p)).send(body),
    };
  };
  const newShop = async (): Promise<Shop> => {
    const phone = uniquePhone();
    const res = await ctx
      .http()
      .post('/api/v1/auth/register-owner')
      .send({
        fullName: 'Owner',
        phone,
        password: PW,
        shopName: `Agro ${phone}`,
        deviceUid: `device-${phone}`,
        businessType: 'AGRI',
      })
      .expect(201);
    return { token: res.body.data.accessToken, branchId: res.body.data.branches[0].id };
  };

  let mine: Shop;
  let other: Shop;
  let ureaId: string;
  let baseUnitId: string;
  let bagUnitId: string;
  let supplierId: string;
  let farmerId: string;
  let licenceId: string;
  let kitId: string;
  let saleId: string;

  it('signs up two agri shops, each with the counter staff role', async () => {
    mine = await newShop();
    other = await newShop();
    const roles = await api(mine).get('/roles').expect(200);
    expect(roles.body.data.map((r: { name: string }) => r.name)).toContain('Counter staff (agri)');
  });

  it('receives fertilizer and sells it to a farmer on credit', async () => {
    const licence = await api(mine)
      .post('/agri/licences', { form: 'FERTILIZER', number: 'FERT-1', validUntil: inDays(200) })
      .expect(201);
    licenceId = licence.body.data.id;

    const product = await api(mine)
      .post('/agri/products', {
        name: 'Urea 45 kg',
        kind: 'FERTILIZER',
        isSubsidised: true,
        baseUnit: 'KG',
        packUnit: 'BAG',
        packQuantity: '45',
      })
      .expect(201);
    ureaId = product.body.data.id;
    const found = await api(mine).get('/agri/search?q=urea').expect(200);
    const hit = found.body.data[0];
    baseUnitId = hit.baseUnit.id;
    bagUnitId = hit.units.find((u: { unitId: string }) => u.unitId !== baseUnitId).unitId;

    const supplier = await api(mine).post('/suppliers', { name: 'Fertiliser Co' }).expect(201);
    supplierId = supplier.body.data.id;
    await api(mine)
      .patch(`/agri/suppliers/${supplierId}`, {
        sourceCertificateRef: 'FORM-O-1',
        returnWindowDays: 60,
      })
      .expect(200);
    await api(mine)
      .post('/purchases', {
        supplierId,
        receiveNow: true,
        items: [
          {
            productId: ureaId,
            unitId: bagUnitId,
            quantity: '10',
            unitCost: '240',
            mrp: '266.50',
            batchNumber: 'U-1',
          },
        ],
      })
      .expect(201);

    const kit = await api(mine)
      .post('/agri/kits', {
        name: 'Paddy kit',
        items: [{ productId: ureaId, unitId: bagUnitId, quantity: '1' }],
      })
      .expect(201);
    kitId = kit.body.data.id;

    const farmer = await api(mine)
      .post('/customers', { name: 'Ramaiah', phone: uniquePhone(), village: 'Kondapur' })
      .expect(201);
    farmerId = farmer.body.data.id;
    const sale = await api(mine)
      .post('/sales', {
        customerId: farmerId,
        items: [{ productId: ureaId, unitId: bagUnitId, quantity: '2' }],
        payments: [],
        posReceiptNo: 'POS-1',
      })
      .expect(201);
    saleId = sale.body.data.id;
    await api(mine).post('/agri/pos-check', { productId: ureaId, posQuantity: '360' }).expect(201);

    const dues = await api(mine).get('/agri/dues/villages').expect(200);
    expect(dues.body.data.villages[0].village).toBe('Kondapur');
  });

  it('refuses an Aadhaar number typed as the PoS receipt number', async () => {
    const res = await api(mine)
      .post('/sales', {
        customerId: farmerId,
        items: [{ productId: ureaId, unitId: bagUnitId, quantity: '1' }],
        payments: [],
        posReceiptNo: '1234 5678 9012',
      })
      .expect(422);
    expect(res.body.error.code).toBe('AADHAAR_NOT_ALLOWED');
  });

  it('the other shop cannot read anything by id', async () => {
    const o = api(other);
    await o.get(`/agri/suppliers/${supplierId}`).expect(404);
    await o.get(`/agri/farmers/${farmerId}`).expect(404);
    await o.get(`/agri/farmers/${farmerId}/reminder`).expect(404);
    await o.get(`/agri/kits/${kitId}/lines`).expect(404);
    await o.get(`/sales/${saleId}`).expect(404);
    const details = await o.get(`/agri/products/${ureaId}/details`);
    expect(details.status === 404 || details.body.data === null).toBe(true);
  });

  it('the other shop lists, registers and reports stay empty', async () => {
    const o = api(other);
    const range = `from=${today()}&to=${today()}`;
    const data = async (path: string) => (await o.get(path).expect(200)).body.data;

    expect(await data('/agri/licences')).toHaveLength(0);
    expect(await data('/agri/kits')).toHaveLength(0);
    expect(await data('/agri/search?q=urea')).toHaveLength(0);
    expect((await data('/agri/dues/villages')).villages).toHaveLength(0);
    expect(JSON.stringify(await data('/agri/dues/farmers?village=Kondapur'))).not.toContain(
      'Ramaiah',
    );
    for (const path of [
      `/agri/registers/form-n?${range}`,
      `/agri/registers/pesticide-dealers?${range}`,
      `/agri/reports/purchases?${range}`,
      `/agri/reports/gst?${range}`,
      '/agri/reports/batches',
      '/agri/reports/expiry?months=12',
      `/agri/reports/written-off?${range}`,
    ]) {
      expect(JSON.stringify(await data(path))).not.toContain(ureaId);
      expect(JSON.stringify(await data(path))).not.toContain('Urea');
    }
    for (const path of [
      '/agri/pos-check',
      '/agri/pos-check/history',
      '/agri/board',
      '/agri/home',
    ]) {
      const text = JSON.stringify(await data(path));
      expect(text).not.toContain('Urea');
      expect(text).not.toContain('Kondapur');
      expect(text).not.toContain('FERT-1');
    }
  });

  it('the other shop cannot change anything', async () => {
    const o = api(other);
    await o.patch(`/agri/licences/${licenceId}`, { isActive: false }).expect(404);
    await o.patch(`/agri/suppliers/${supplierId}`, { returnWindowDays: 1 }).expect(404);
    await o.patch(`/agri/kits/${kitId}`, { name: 'Taken over' }).expect(404);
    await o.put(`/agri/products/${ureaId}/details`, { kind: 'OTHER' }).expect(404);
    const check = await o.post('/agri/pos-check', { productId: ureaId, posQuantity: '1' });
    expect(check.body.error.code).toBe('NOT_SUBSIDISED'); // not found in this shop
    const stolen = await o.post('/agri/kits', {
      name: 'Borrowed',
      items: [{ productId: ureaId, unitId: bagUnitId, quantity: '1' }],
    });
    expect(stolen.status).toBeGreaterThanOrEqual(400);
    expect(stolen.status).toBeLessThan(500);

    // and nothing of mine moved
    const supplier = await api(mine).get(`/agri/suppliers/${supplierId}`).expect(200);
    expect(supplier.body.data.returnWindowDays).toBe(60);
    const licences = await api(mine).get('/agri/licences').expect(200);
    expect(licences.body.data[0].isActive).toBe(true);
    const kits = await api(mine).get('/agri/kits').expect(200);
    expect(kits.body.data.map((k: { name: string }) => k.name)).toEqual(['Paddy kit']);
  });
});
