import { randomUUID } from 'node:crypto';
import {
  IntegrationApp,
  TestSchema,
  createIntegrationApp,
  createTestSchema,
  testDbUrl,
  uniquePhone,
} from './harness';

/** Recipes (F5): a bill takes each recipe item out of raw stock, and a cancelled bill puts it back. */
const suite = testDbUrl() ? describe : describe.skip;
const PW = 'Str0ng-Pass!';

suite('Food recipes (real database)', () => {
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
      post: (p: string, body: object = {}) =>
        a(ctx.http().post(b + p))
          .set('idempotency-key', randomUUID())
          .send(body),
      put: (p: string, body: object) => a(ctx.http().put(b + p)).send(body),
    };
  };
  const register = async (): Promise<Shop> => {
    const phone = uniquePhone();
    const res = await ctx
      .http()
      .post('/api/v1/auth/register-owner')
      .send({
        fullName: 'Owner',
        phone,
        password: PW,
        shopName: `Food ${phone}`,
        deviceUid: `device-${phone}`,
        businessType: 'FOOD',
      })
      .expect(201);
    return { token: res.body.data.accessToken, branchId: res.body.data.branches[0].id };
  };

  let A: Shop;
  let B: Shop;
  let U: Record<string, string>;
  let pav: string;
  let potato: string;
  let bhaji: string;
  let wada: string;
  let sevPuri: string;
  let bhajiOfB: string;
  let saleId: string;

  const onHand = async (shop: Shop, productId: string) =>
    (await api(shop).get(`/inventory/balances/${productId}`).expect(200)).body.data
      .quantityOnHand as string;

  /** A dish: one price on the base unit (PCS), and optionally a plate price (a plate holds 2 pieces). */
  const dish = async (shop: Shop, name: string, price: string, plate?: string): Promise<string> => {
    const u = Object.fromEntries(
      ((await api(shop).get('/units').expect(200)).body.data as { id: string; code: string }[]).map(
        (x) => [x.code, x.id],
      ),
    );
    const res = await api(shop)
      .post('/products', {
        name,
        type: 'COUNT',
        baseUnitId: u.PCS,
        kind: 'MENU_ITEM',
        isVeg: true,
        ...(plate
          ? { conversions: [{ unitId: u.PLATE, factorToBase: '2', isSaleUnit: true }] }
          : {}),
        prices: [
          { unitId: u.PCS, quantity: '1', price },
          ...(plate ? [{ unitId: u.PLATE, quantity: '1', price: plate }] : []),
        ],
      })
      .expect(201);
    return res.body.data.id as string;
  };

  it('sets up raw stock: 100 pav and 5 kg potato (kept in grams)', async () => {
    A = await register();
    B = await register();
    U = Object.fromEntries(
      ((await api(A).get('/units').expect(200)).body.data as { id: string; code: string }[]).map(
        (u) => [u.code, u.id],
      ),
    );
    bhaji = await dish(A, 'Pav Bhaji', '60.00');
    wada = await dish(A, 'Wada Pav', '35.00', '60.00');
    sevPuri = await dish(A, 'Sev Puri', '40.00');
    bhajiOfB = await dish(B, 'Pav Bhaji', '60.00');

    pav = (
      await api(A).post('/products', { name: 'Pav', type: 'COUNT', baseUnitId: U.PCS }).expect(201)
    ).body.data.id;
    potato = (
      await api(A)
        .post('/products', {
          name: 'Potato',
          type: 'WEIGHT',
          baseUnitId: U.G,
          conversions: [{ unitId: U.KG, isPurchaseUnit: true }],
        })
        .expect(201)
    ).body.data.id;
    const supplier = (await api(A).post('/suppliers', { name: 'Mandi' }).expect(201)).body.data.id;
    await api(A)
      .post('/purchases', {
        supplierId: supplier,
        receiveNow: true,
        items: [
          { productId: pav, unitId: U.PCS, quantity: '100', unitCost: '5' },
          { productId: potato, unitId: U.KG, quantity: '5', unitCost: '30' },
        ],
      })
      .expect(201);
    expect(await onHand(A, potato)).toBe('5000.000');
  });

  it('saves a recipe, checks it, and shows food cost and margin', async () => {
    await api(A)
      .put(`/food/menu/${bhaji}/recipe`, {
        options: [
          {
            unitId: U.PCS,
            lines: [
              { rawProductId: pav, unitId: U.PCS, quantity: '2' },
              { rawProductId: potato, unitId: U.G, quantity: '120' },
            ],
          },
        ],
      })
      .expect(200);
    const r = (await api(A).get(`/food/menu/${bhaji}/recipe`).expect(200)).body.data;
    expect(r.options[0].lines).toHaveLength(2);
    expect(r.options[0].foodCost).toBe('13.60'); // 2 pav x 5 + 120 g x 0.03
    expect(r.options[0].margin).toBe('46.40');
  });

  it('refuses a recipe that uses a menu item, another shop product, or zero', async () => {
    const bad = (lines: object[]) =>
      api(A).put(`/food/menu/${bhaji}/recipe`, { options: [{ unitId: U.PCS, lines }] });
    await bad([{ rawProductId: sevPuri, unitId: U.PCS, quantity: '1' }]).expect(422);
    await bad([{ rawProductId: pav, unitId: U.PCS, quantity: '0' }]).expect(422);
    await bad([{ rawProductId: pav, unitId: U.KG, quantity: '1' }]).expect(422);
    const theirs = (
      await api(B)
        .post('/products', { name: 'Their potato', type: 'WEIGHT', baseUnitId: U.G })
        .expect(201)
    ).body.data.id;
    await bad([{ rawProductId: theirs, unitId: U.G, quantity: '5' }]).expect(404);
  });

  it('selling 3 plates takes exactly recipe x 3, and shows the bill in stock history', async () => {
    const sale = await api(A)
      .post('/sales', {
        items: [{ productId: bhaji, unitId: U.PCS, quantity: '3' }],
        payments: [{ method: 'CASH', amount: '180.00' }],
      })
      .expect(201);
    saleId = sale.body.data.id;
    expect(await onHand(A, pav)).toBe('94.000');
    expect(await onHand(A, potato)).toBe('4640.000');
    const moves = (await api(A).get(`/inventory/movements?productId=${potato}`).expect(200)).body
      .data as { billNumber: string | null; quantity: string }[];
    expect(
      moves.some((m) => m.billNumber === sale.body.data.saleNumber && m.quantity === '-360.000'),
    ).toBe(true);
    expect((await api(A).get('/inventory/reconciliation').expect(200)).body.data.consistent).toBe(
      true,
    );
  });

  it('plate and single use their own recipes', async () => {
    const plate = (await api(A).get(`/food/menu/${wada}/recipe`).expect(200)).body.data.options as {
      unitId: string;
      label: string;
    }[];
    expect(plate.map((o) => o.label).sort()).toEqual(['Plate', 'Regular']);
    const unit = (l: string) => plate.find((o) => o.label === l)!.unitId;
    await api(A)
      .put(`/food/menu/${wada}/recipe`, {
        options: [
          { unitId: unit('Plate'), lines: [{ rawProductId: pav, unitId: U.PCS, quantity: '2' }] },
          { unitId: unit('Regular'), lines: [{ rawProductId: pav, unitId: U.PCS, quantity: '1' }] },
        ],
      })
      .expect(200);
    const before = Number(await onHand(A, pav));
    await api(A)
      .post('/sales', {
        items: [
          { productId: wada, unitId: unit('Plate'), quantity: '1' },
          { productId: wada, unitId: unit('Regular'), quantity: '1' },
        ],
        payments: [{ method: 'CASH', amount: '95.00' }],
      })
      .expect(201);
    expect(Number(await onHand(A, pav))).toBe(before - 3);
  });

  it('a dish with no recipe sells and takes nothing', async () => {
    const before = await onHand(A, pav);
    await api(A)
      .post('/sales', {
        items: [{ productId: sevPuri, unitId: U.PCS, quantity: '2' }],
        payments: [{ method: 'CASH', amount: '80.00' }],
      })
      .expect(201);
    expect(await onHand(A, pav)).toBe(before);
  });

  it('cancelling the bill puts the raw stock back with new movements and keeps the old ones', async () => {
    const before = (await api(A).get(`/inventory/movements?productId=${potato}`).expect(200)).body
      .data as { id: string }[];
    await api(A).post(`/sales/${saleId}/cancel`, { reason: 'customer left' }).expect(200);
    expect(await onHand(A, potato)).toBe('5000.000');
    expect(await onHand(A, pav)).toBe('97.000'); // 100 - 3 (wada sale) ; bhaji plates returned
    const after = (await api(A).get(`/inventory/movements?productId=${potato}`).expect(200)).body
      .data as { id: string }[];
    expect(after.length).toBe(before.length + 1);
    for (const m of before) expect(after.some((x) => x.id === m.id)).toBe(true);
    expect((await api(A).get('/inventory/reconciliation').expect(200)).body.data.consistent).toBe(
      true,
    );
  });

  it('selling when potato is short succeeds and warns', async () => {
    const sale = await api(A)
      .post('/sales', {
        items: [{ productId: bhaji, unitId: U.PCS, quantity: '50' }],
        payments: [{ method: 'CASH', amount: '3000.00' }],
      })
      .expect(201);
    const short = sale.body.data.rawStockWarnings as { name: string }[];
    expect(short.map((x) => x.name).sort()).toEqual(['Pav', 'Potato']); // 50 plates need 100 pav and 6 kg potato
    expect(Number(await onHand(A, potato))).toBeLessThan(0);
    const w = (await api(A).get('/food/warnings').expect(200)).body.data as {
      name: string;
      message: string;
    }[];
    expect(w.find((x) => x.name === 'Potato')!.message).toBe(
      "Potato went below zero. Did you enter today's purchase?",
    );
  });

  it('shop B cannot read or change shop A recipes', async () => {
    await api(B).get(`/food/menu/${bhaji}/recipe`).expect(404);
    await api(B).put(`/food/menu/${bhaji}/recipe`, { options: [] }).expect(404);
    expect(((await api(B).get('/food/warnings').expect(200)).body.data as unknown[]).length).toBe(
      0,
    );
    const mine = (await api(B).get(`/food/menu/${bhajiOfB}/recipe`).expect(200)).body.data;
    expect(mine.options[0].lines).toHaveLength(0);
  });
});
