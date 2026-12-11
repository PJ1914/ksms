import { randomUUID } from 'node:crypto';
import {
  IntegrationApp,
  TestSchema,
  createIntegrationApp,
  createTestSchema,
  testDbUrl,
  uniquePhone,
} from './harness';

/**
 * Food counter (docs/architecture/FOOD.md): menu items are dishes made to order. They sell without stock, never
 * move stock of their own, can be marked sold out, and a second shop can neither see nor change them.
 */
const suite = testDbUrl() ? describe : describe.skip;
const PW = 'Str0ng-Pass!';

suite('Food counter menu items (real database)', () => {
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
    orgId: string;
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
      patch: (p: string, body: object) => a(ctx.http().patch(b + p)).send(body),
    };
  };
  const newShop = async (businessType: string): Promise<Shop> => {
    const phone = uniquePhone();
    const res = await ctx
      .http()
      .post('/api/v1/auth/register-owner')
      .send({
        fullName: 'Owner',
        phone,
        password: PW,
        shopName: `Shop ${phone}`,
        deviceUid: `device-${phone}`,
        businessType,
      })
      .expect(201);
    return {
      token: res.body.data.accessToken,
      branchId: res.body.data.branches[0].id,
      orgId: res.body.data.organization.id,
    };
  };
  const cash = (amount: string) => [{ method: 'CASH', amount }];

  let food: Shop;
  let other: Shop;
  let kirana: Shop;
  let pcs: string;
  let plate: string;
  let wadaId: string;
  let sevId: string;
  let potatoId: string;
  let potatoUnit: string;

  it('signs up a food shop with the Counter and Kitchen roles and no fixed menu groups', async () => {
    food = await newShop('FOOD');
    other = await newShop('FOOD');
    kirana = await newShop('KIRANA');

    const roles = (await api(food).get('/roles').expect(200)).body.data as {
      id: string;
      name: string;
    }[];
    expect(roles.map((r) => r.name)).toEqual(
      expect.arrayContaining(['Counter (food)', 'Kitchen (KOT)']),
    );
    const kitchen = roles.find((r) => r.name === 'Kitchen (KOT)')!;
    const detail = (await api(food).get(`/roles/${kitchen.id}`).expect(200)).body.data;
    // the kitchen phone may only see and update kitchen orders: no prices, bills or reports
    expect([...detail.permissions].sort()).toEqual(['kot.read', 'kot.update']);

    const cats = (await api(food).get('/categories').expect(200)).body.data as { name: string }[];
    // no chaat groups forced on a cafe or a restaurant: each food shop names its own
    expect(cats.map((c) => c.name)).not.toContain('Puri');
    const kiranaRoles = (await api(kirana).get('/roles').expect(200)).body.data as {
      name: string;
    }[];
    expect(kiranaRoles.map((r) => r.name)).not.toContain('Kitchen (KOT)');

    const units = (await api(food).get('/units').expect(200)).body.data as {
      id: string;
      code: string;
    }[];
    pcs = units.find((u) => u.code === 'PCS')!.id;
    plate = units.find((u) => u.code === 'PLATE')!.id;
    expect(plate).toBeTruthy();
  });

  it('refuses a menu item in a shop that is not a food counter', async () => {
    const res = await api(kirana)
      .post('/products', {
        name: 'Pav Bhaji',
        type: 'COUNT',
        baseUnitId: pcs,
        kind: 'MENU_ITEM',
        prices: [{ unitId: pcs, price: '60.00' }],
      })
      .expect(422);
    expect(res.body.error.code).toBe('NOT_A_FOOD_SHOP');
  });

  it('creates menu items with a single and a plate price, and refuses batches on them', async () => {
    const wada = await api(food)
      .post('/products', {
        name: 'Wada Pav',
        type: 'COUNT',
        baseUnitId: pcs,
        kind: 'MENU_ITEM',
        isVeg: true,
        conversions: [{ unitId: plate, factorToBase: '2', isSaleUnit: true }],
        prices: [
          { unitId: pcs, quantity: '1', price: '35.00' },
          { unitId: plate, quantity: '1', price: '60.00' },
        ],
      })
      .expect(201);
    wadaId = wada.body.data.id;
    expect(wada.body.data).toMatchObject({ kind: 'MENU_ITEM', isVeg: true, isAvailable: true });

    const sev = await api(food)
      .post('/products', {
        name: 'Sev Puri',
        type: 'COUNT',
        baseUnitId: pcs,
        kind: 'MENU_ITEM',
        isVeg: true,
        prices: [{ unitId: pcs, price: '40.00' }],
      })
      .expect(201);
    sevId = sev.body.data.id;

    const tracked = await api(food)
      .post('/products', {
        name: 'Tracked dish',
        type: 'COUNT',
        baseUnitId: pcs,
        kind: 'MENU_ITEM',
        trackExpiry: true,
        prices: [{ unitId: pcs, price: '10.00' }],
      })
      .expect(422);
    expect(tracked.body.error.code).toBe('MENU_ITEM_NOT_TRACKED');

    // veg / non-veg is for dishes only
    const veg = await api(food)
      .post('/products', {
        name: 'Potato',
        type: 'WEIGHT',
        baseUnitId: (
          (await api(food).get('/units').expect(200)).body.data as { id: string; code: string }[]
        ).find((u) => u.code === 'KG')!.id,
        isVeg: true,
      })
      .expect(422);
    expect(veg.body.error.code).toBe('VEG_ONLY_FOR_MENU');
  });

  it('keeps menu items out of the stock list, and refuses to put stock on one', async () => {
    const list = (await api(food).get('/inventory/balances?pageSize=100').expect(200)).body
      .data as { productId: string }[];
    expect(list.map((r) => r.productId)).not.toContain(wadaId);

    // raw stock is still a normal product with stock
    const units = (await api(food).get('/units').expect(200)).body.data as {
      id: string;
      code: string;
    }[];
    potatoUnit = units.find((u) => u.code === 'KG')!.id;
    const potato = await api(food)
      .post('/products', {
        name: 'Potato',
        type: 'WEIGHT',
        baseUnitId: potatoUnit,
        prices: [{ unitId: potatoUnit, quantity: '1', price: '30.00' }],
      })
      .expect(201);
    potatoId = potato.body.data.id;
    await api(food)
      .post('/inventory/opening-stock', {
        productId: potatoId,
        unitId: potatoUnit,
        quantity: '10',
        unitCost: '20.00',
      })
      .expect(201);

    const refused = await api(food)
      .post('/inventory/opening-stock', {
        productId: wadaId,
        unitId: pcs,
        quantity: '10',
        unitCost: '5.00',
      })
      .expect(422);
    expect(refused.body.error.code).toBe('MENU_ITEM_NOT_STOCKED');
    const after = (await api(food).get('/inventory/balances?pageSize=100').expect(200)).body
      .data as { productId: string }[];
    expect(after.map((r) => r.productId)).toEqual([potatoId]);
  });

  let saleId: string;
  let wadaLineId: string;

  it('sells dishes with no stock: plate and single prices, no stock moved, no tax', async () => {
    const sale = await api(food)
      .post('/sales', {
        items: [
          { productId: wadaId, unitId: plate, quantity: '2' },
          { productId: wadaId, unitId: pcs, quantity: '1' },
          { productId: sevId, unitId: pcs, quantity: '1' },
        ],
        payments: cash('195.00'),
      })
      .expect(201);
    saleId = sale.body.data.id;
    // 2 plates (60) + 1 single (35) + 1 Sev Puri (40)
    expect(sale.body.data.total).toBe('195.00');
    expect(sale.body.data.cgstTotal ?? '0.00').toBe('0.00');

    const moved = await ctx.prisma.stockMovement.count({
      where: { organizationId: food.orgId, productId: { in: [wadaId, sevId] } },
    });
    expect(moved).toBe(0);
    const detail = (await api(food).get(`/sales/${saleId}`).expect(200)).body.data;
    wadaLineId = detail.items.find((i: { productId: string }) => i.productId === wadaId).id;
  });

  it('sells a dish and raw stock on one bill: only the raw stock moves', async () => {
    const sale = await api(food)
      .post('/sales', {
        items: [
          { productId: sevId, unitId: pcs, quantity: '1' },
          { productId: potatoId, unitId: potatoUnit, quantity: '1' },
        ],
        payments: cash('70.00'),
      })
      .expect(201);
    expect(sale.body.data.id).toBeTruthy();
    const stock = (await api(food).get(`/inventory/balances/${potatoId}`).expect(200)).body.data;
    expect(stock.quantityOnHand).toBe('9.000');
    expect(await ctx.prisma.stockMovement.count({ where: { productId: sevId } })).toBe(0);
  });

  it('shows what a dish sold for in the preview without any stock warning', async () => {
    const p = await api(food)
      .post('/sales/preview', {
        items: [{ productId: sevId, unitId: pcs, quantity: '500' }],
        payments: [],
      })
      .expect(200);
    expect(p.body.data.warnings.stock).toEqual([]);
  });

  it('returns a dish without putting anything back on a shelf', async () => {
    const ret = await api(food)
      .post('/sale-returns', {
        saleId,
        reason: 'Customer did not like it',
        refundTo: 'CASH',
        items: [{ saleItemId: wadaLineId, quantity: '1', disposition: 'SALEABLE' }],
      })
      .expect(201);
    expect(ret.body.data.id).toBeTruthy();
    expect(await ctx.prisma.stockMovement.count({ where: { productId: wadaId } })).toBe(0);
  });

  it('cancels a bill with dishes without any stock movement', async () => {
    const sale = await api(food)
      .post('/sales', {
        items: [{ productId: sevId, unitId: pcs, quantity: '3' }],
        payments: cash('120.00'),
      })
      .expect(201);
    await api(food)
      .post(`/sales/${sale.body.data.id}/cancel`, { reason: 'Wrong table' })
      .expect(200);
    expect(await ctx.prisma.stockMovement.count({ where: { productId: sevId } })).toBe(0);
  });

  it('marks a dish sold out and refuses to bill it until it is back', async () => {
    const off = await api(food)
      .patch(`/products/${sevId}/availability`, { isAvailable: false })
      .expect(200);
    expect(off.body.data.isAvailable).toBe(false);

    const refused = await api(food)
      .post('/sales', {
        items: [{ productId: sevId, unitId: pcs, quantity: '1' }],
        payments: cash('40.00'),
      })
      .expect(422);
    expect(refused.body.error.code).toBe('ITEM_SOLD_OUT');

    await api(food).patch(`/products/${sevId}/availability`, { isAvailable: true }).expect(200);
    await api(food)
      .post('/sales', {
        items: [{ productId: sevId, unitId: pcs, quantity: '1' }],
        payments: cash('40.00'),
      })
      .expect(201);
  });

  it('sends dishes to the phone with their kind and sold-out state', async () => {
    await api(food).patch(`/products/${sevId}/availability`, { isAvailable: false }).expect(200);
    const feed = (await api(food).get('/sync/products').expect(200)).body.data as {
      id: string;
      kind: string;
      isVeg: boolean | null;
      isAvailable: boolean;
    }[];
    expect(feed.find((p) => p.id === sevId)).toMatchObject({
      kind: 'MENU_ITEM',
      isVeg: true,
      isAvailable: false,
    });
    expect(feed.find((p) => p.id === potatoId)).toMatchObject({ kind: 'STOCK', isAvailable: true });
    await api(food).patch(`/products/${sevId}/availability`, { isAvailable: true }).expect(200);
  });

  it('only menu items can be marked sold out', async () => {
    const res = await api(food)
      .patch(`/products/${potatoId}/availability`, { isAvailable: false })
      .expect(422);
    expect(res.body.error.code).toBe('NOT_A_MENU_ITEM');
  });

  it('keeps bills, stock and money consistent with dishes on them', async () => {
    const r = (await api(food).get('/sales/reconciliation').expect(200)).body.data;
    expect(r.consistent).toBe(true);
  });

  it('counts dish groups apart from stock groups, so the Stock screen does not list dish groups', async () => {
    const group = (await api(food).post('/categories', { name: 'Chaat' }).expect(201)).body.data
      .id as string;
    await ctx.prisma.product.update({ where: { id: sevId }, data: { categoryId: group } });
    const count = async (kind: string) =>
      (
        (await api(food).get(`/categories?kind=${kind}`).expect(200)).body.data as {
          id: string;
          productCount: number;
        }[]
      ).find((c) => c.id === group)!.productCount;
    expect(await count('MENU_ITEM')).toBe(1);
    expect(await count('STOCK')).toBe(0);
    await api(food).get('/categories?kind=NOPE').expect(400);
  });

  it('never shows one shop the menu of another, or lets it change it', async () => {
    await api(other).get(`/products/${wadaId}`).expect(404);
    await api(other).patch(`/products/${wadaId}/availability`, { isAvailable: false }).expect(404);
    await api(other)
      .post('/sales', {
        items: [{ productId: wadaId, unitId: pcs, quantity: '1' }],
        payments: cash('35.00'),
      })
      .expect(404);
    const theirs = (await api(other).get('/products?kind=MENU_ITEM').expect(200)).body
      .data as unknown[];
    expect(theirs).toEqual([]);
    const mine = (await api(food).get('/products?kind=MENU_ITEM').expect(200)).body.data as {
      id: string;
    }[];
    expect(mine.map((p) => p.id).sort()).toEqual([sevId, wadaId].sort());
  });
});
