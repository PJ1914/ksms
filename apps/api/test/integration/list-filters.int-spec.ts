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
 * List filters behind the phone's "Sort & filter" sheet: stock by level, product status and quantity order;
 * customers who are all clear or owe at least an amount. Real PostgreSQL.
 */
const suite = testDbUrl() ? describe : describe.skip;

suite('List filters (real database)', () => {
  jest.setTimeout(300_000);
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
    pcs: string;
  }
  const api = (s: Shop) => {
    const a = <T extends { set(k: string, v: string): T }>(r: T) =>
      r.set('Authorization', `Bearer ${s.token}`).set('x-branch-id', s.branchId);
    return {
      get: (p: string) => a(ctx.http().get(`/api/v1${p}`)),
      post: (p: string, body: object) =>
        a(ctx.http().post(`/api/v1${p}`))
          .set('idempotency-key', randomUUID())
          .send(body),
      patch: (p: string, body: object) => a(ctx.http().patch(`/api/v1${p}`)).send(body),
    };
  };
  const newShop = async (): Promise<Shop> => {
    const phone = uniquePhone();
    const x = (
      await ctx
        .http()
        .post('/api/v1/auth/register-owner')
        .send({
          fullName: 'Owner',
          phone,
          password: 'Str0ng-Pass!',
          shopName: `Shop ${phone}`,
          deviceUid: `device-${phone}`,
        })
        .expect(201)
    ).body.data;
    const s = { token: x.accessToken, branchId: x.branches[0].id, pcs: '' };
    const units = (await api(s).get('/units').expect(200)).body.data as {
      id: string;
      code: string;
    }[];
    s.pcs = units.find((u) => u.code === 'PCS')!.id;
    return s;
  };
  const product = async (s: Shop, name: string, stock: string) => {
    const p = (
      await api(s)
        .post('/products', {
          name,
          type: 'COUNT',
          baseUnitId: s.pcs,
          prices: [{ unitId: s.pcs, price: '10' }],
        })
        .expect(201)
    ).body.data as { id: string };
    if (stock !== '0') {
      await api(s)
        .post('/inventory/opening-stock', {
          productId: p.id,
          unitId: s.pcs,
          quantity: stock,
          unitCost: '5',
        })
        .expect(201);
    }
    return p.id;
  };
  const names = (res: { body: { data: { name: string }[] } }) => res.body.data.map((r) => r.name);

  it('stock: out of stock, product status, and sort by quantity or name either way', async () => {
    const s = await newShop();
    const apple = await product(s, 'Apple', '5');
    await product(s, 'Banana', '0');
    await product(s, 'Cherry', '20');
    const dates = await product(s, 'Dates', '0');
    await api(s).patch(`/products/${dates}`, { status: 'INACTIVE' }).expect(200);
    void apple;

    expect(names(await api(s).get('/inventory/balances').expect(200))).toEqual([
      'Apple',
      'Banana',
      'Cherry',
      'Dates',
    ]);
    expect(names(await api(s).get('/inventory/balances?outOfStock=true').expect(200))).toEqual([
      'Banana',
      'Dates',
    ]);
    expect(names(await api(s).get('/inventory/balances?status=INACTIVE').expect(200))).toEqual([
      'Dates',
    ]);
    expect(
      names(await api(s).get('/inventory/balances?status=ACTIVE&outOfStock=true').expect(200)),
    ).toEqual(['Banana']);
    // quantity order; equal quantities fall back to the name
    expect(
      names(await api(s).get('/inventory/balances?sort=quantity&order=asc').expect(200)),
    ).toEqual(['Banana', 'Dates', 'Apple', 'Cherry']);
    expect(
      names(await api(s).get('/inventory/balances?sort=quantity&order=desc').expect(200)),
    ).toEqual(['Cherry', 'Apple', 'Banana', 'Dates']);
    expect(names(await api(s).get('/inventory/balances?order=desc').expect(200))).toEqual([
      'Dates',
      'Cherry',
      'Banana',
      'Apple',
    ]);
    // the order paginates without overlap
    const p1 = names(
      await api(s).get('/inventory/balances?sort=quantity&pageSize=2&page=1').expect(200),
    );
    const p2 = names(
      await api(s).get('/inventory/balances?sort=quantity&pageSize=2&page=2').expect(200),
    );
    expect([...p1, ...p2]).toEqual(['Banana', 'Dates', 'Apple', 'Cherry']);

    await api(s).get('/inventory/balances?sort=price').expect(400);
    await api(s).get('/inventory/balances?status=GONE').expect(400);
  });

  it('stock: several categories, levels and statuses at once; order of adding and of last change', async () => {
    const s = await newShop();
    const category = async (name: string) =>
      (await api(s).post('/categories', { name }).expect(201)).body.data.id as string;
    const oil = await category('Oil');
    const rice = await category('Rice');
    const soap = await category('Soap');
    const inCat = async (name: string, stock: string, categoryId: string) => {
      const id = await product(s, name, stock);
      await api(s).patch(`/products/${id}`, { categoryId }).expect(200);
      return id;
    };
    const ghee = await inCat('Ghee', '5', oil);
    await inCat('Basmati', '0', rice);
    await inCat('Lux', '20', soap);
    const get = async (qs: string) =>
      names(await api(s).get(`/inventory/balances?${qs}`).expect(200));

    // two categories: a product in either is listed
    expect(await get(`categoryIds=${oil},${rice}`)).toEqual(['Basmati', 'Ghee']);
    expect(await get(`categoryIds=${soap}`)).toEqual(['Lux']);
    // two levels: out of stock OR in stock
    expect(await get('levels=out,in')).toEqual(['Basmati', 'Ghee', 'Lux']);
    expect(await get('levels=out')).toEqual(['Basmati']);
    // levels and categories narrow each other
    expect(await get(`levels=in&categoryIds=${oil},${rice}`)).toEqual(['Ghee']);
    // two statuses
    const lux = (await api(s).get('/inventory/balances?q=Lux').expect(200)).body.data[0].productId;
    await api(s).patch(`/products/${lux}`, { status: 'INACTIVE' }).expect(200);
    expect(await get('statuses=ACTIVE,INACTIVE')).toEqual(['Basmati', 'Ghee', 'Lux']);
    expect(await get('statuses=INACTIVE')).toEqual(['Lux']);

    // first added to last, and back
    expect(await get('sort=created&order=asc')).toEqual(['Ghee', 'Basmati', 'Lux']);
    expect(await get('sort=created&order=desc')).toEqual(['Lux', 'Basmati', 'Ghee']);
    // a stock change counts as a modification: Ghee moves to the front of "recently modified"
    await api(s)
      .post('/inventory/opening-stock', {
        productId: ghee,
        unitId: s.pcs,
        quantity: '1',
        unitCost: '5',
      })
      .expect(201);
    expect((await get('sort=updated&order=desc'))[0]).toBe('Ghee');
    expect((await get('sort=updated&order=asc')).at(-1)).toBe('Ghee');

    await api(s).get('/inventory/balances?levels=lots').expect(400);
    await api(s).get('/inventory/balances?categoryIds=not-a-uuid').expect(400);
    // a category from nowhere matches nothing rather than failing
    expect(await get('categoryIds=0198a000-0000-7000-8000-000000000000')).toEqual([]);
  });

  it('khata: all clear, and owes at least an amount', async () => {
    const s = await newShop();
    const customer = async (name: string, openingBalance?: string) => {
      const c = (await api(s).post('/customers', { name, phone: uniquePhone() }).expect(201)).body
        .data as { id: string };
      if (openingBalance) {
        await api(s)
          .post(`/customers/${c.id}/ledger/adjust`, {
            direction: 'DEBIT',
            entryType: 'OPENING_BALANCE',
            amount: openingBalance,
            description: 'Old khata book',
          })
          .expect(201);
      }
    };
    await customer('Asha', '1200');
    await customer('Bala', '300');
    await customer('Chitra');

    expect(names(await api(s).get('/customers?settled=true').expect(200))).toEqual(['Chitra']);
    expect(names(await api(s).get('/customers?minOwed=500').expect(200))).toEqual(['Asha']);
    expect(names(await api(s).get('/customers?minOwed=300').expect(200))).toEqual(['Asha', 'Bala']);
    expect(names(await api(s).get('/customers?minOwed=0').expect(200))).toEqual(['Asha', 'Bala']); // "owes at least ₹0" still means owes something
    await api(s).get('/customers?minOwed=lots').expect(400);

    // another shop sees none of them, whatever the filter
    const other = await newShop();
    expect((await api(other).get('/customers?minOwed=1').expect(200)).body.data).toEqual([]);
  });
});
