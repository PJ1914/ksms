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
 * Fast billing shortcuts: "sold most often" for the counter and "same as last time" for a customer. Read-only,
 * branch-scoped, never another shop's data, and never priced (the bill preview prices the lines). Real PostgreSQL.
 */
const suite = testDbUrl() ? describe : describe.skip;
const PW = 'Str0ng-Pass!';

suite('Fast billing shortcuts (real database)', () => {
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
    const b = '/api/v1';
    return {
      get: (p: string) => a(ctx.http().get(b + p)),
      post: (p: string, body: object = {}) =>
        a(ctx.http().post(b + p))
          .set('idempotency-key', randomUUID())
          .send(body),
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
        shopName: `Shop ${phone}`,
        deviceUid: `device-${phone}`,
      })
      .expect(201);
    const x = res.body.data;
    const s = { token: x.accessToken, branchId: x.branches[0].id, pcs: '' };
    const units = (await api(s).get('/units').expect(200)).body.data as {
      id: string;
      code: string;
    }[];
    s.pcs = units.find((u) => u.code === 'PCS')!.id;
    return s;
  };
  let n = 0;
  /** A piece item at this price with 100 in stock (bought at 5). */
  const piece = async (s: Shop, price: string) => {
    const p = (
      await api(s)
        .post('/products', {
          name: `Item ${++n}`,
          type: 'COUNT',
          baseUnitId: s.pcs,
          prices: [{ unitId: s.pcs, price }],
        })
        .expect(201)
    ).body.data as { id: string; name: string };
    await api(s)
      .post('/inventory/opening-stock', {
        productId: p.id,
        unitId: s.pcs,
        quantity: '100',
        unitCost: '5',
      })
      .expect(201);
    return p;
  };
  /** A cash bill (or a khata bill when a customer is given and nothing is paid). */
  const bill = async (
    s: Shop,
    lines: [string, string][],
    customerId?: string,
  ): Promise<{ id: string; total: string }> => {
    const items = lines.map(([productId, quantity]) => ({ productId, unitId: s.pcs, quantity }));
    const preview = (
      await api(s)
        .post('/sales/preview', { items, ...(customerId ? { customerId } : {}) })
        .expect(200)
    ).body.data as { total: string };
    return (
      await api(s)
        .post('/sales', {
          items,
          ...(customerId
            ? { customerId, payments: [] } // all of it on khata
            : { payments: [{ method: 'CASH', amount: preview.total }] }),
        })
        .expect(201)
    ).body.data;
  };
  const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

  it('"sold most often" ranks by how many bills a product was on, and leaves out cancelled bills and inactive products', async () => {
    const s = await newShop();
    const empty = (await api(s).get('/sales/quick-items').expect(200)).body.data;
    expect(empty).toEqual({ items: [] });

    const [a, b, c, d] = [
      await piece(s, '10'),
      await piece(s, '20'),
      await piece(s, '30'),
      await piece(s, '40'),
    ];
    await bill(s, [[a.id, '1']]);
    await bill(s, [
      [a.id, '5'],
      [b.id, '1'],
    ]); // quantity does not matter, the number of bills does
    await bill(s, [
      [a.id, '1'],
      [b.id, '1'],
      [c.id, '1'],
    ]);
    for (let i = 0; i < 4; i++) await bill(s, [[d.id, '1']]);
    // a cancelled bill of C counts for nothing
    const cancelled = await bill(s, [[c.id, '1']]);
    await api(s).post(`/sales/${cancelled.id}/cancel`, { reason: 'wrong item' }).expect(200);

    let items = (await api(s).get('/sales/quick-items').expect(200)).body.data.items;
    expect(ids(items)).toEqual([d.id, a.id, b.id, c.id]);
    expect(items[1]).toEqual({
      id: a.id,
      name: a.name,
      hasSalePacks: false,
      baseUnit: { id: s.pcs, code: 'PCS' },
      basePrice: '10.00',
    });

    // a product taken off sale drops out
    await api(s).patch(`/products/${d.id}`, { status: 'INACTIVE' }).expect(200);
    items = (await api(s).get('/sales/quick-items').expect(200)).body.data.items;
    expect(ids(items)).toEqual([a.id, b.id, c.id]);
  });

  it('"same as last time" gives the lines of the customer\'s latest completed bill, joined per product', async () => {
    const s = await newShop();
    const [milk, bread, eggs] = [await piece(s, '30'), await piece(s, '40'), await piece(s, '6')];
    const cust = (
      await api(s)
        .post('/customers', { name: 'Lakshmi', phone: uniquePhone(), creditLimit: '5000' })
        .expect(201)
    ).body.data as { id: string };

    const none = (
      await api(s).get(`/sales/quick-items/last-bill?customerId=${cust.id}`).expect(200)
    ).body.data;
    expect(none).toEqual({ saleId: null, saleNumber: null, soldAt: null, lines: [] });

    await bill(s, [[bread.id, '9']], cust.id); // an older bill
    const usual = await bill(
      s,
      [
        [milk.id, '2'],
        [eggs.id, '6'],
        [milk.id, '1'], // the same product twice becomes one line of 3
      ],
      cust.id,
    );
    // the newest bill was cancelled, so the one before it is "last time"
    const wrong = await bill(s, [[bread.id, '1']], cust.id);
    await api(s).post(`/sales/${wrong.id}/cancel`, { reason: 'customer changed mind' }).expect(200);
    // a walk-in bill afterwards is not this customer's
    await bill(s, [[bread.id, '4']]);

    const last = (
      await api(s).get(`/sales/quick-items/last-bill?customerId=${cust.id}`).expect(200)
    ).body.data;
    expect(last.saleId).toBe(usual.id);
    expect(last.lines).toEqual([
      { productId: milk.id, name: milk.name, unitId: s.pcs, unitCode: 'PCS', quantity: '3.000' },
      { productId: eggs.id, name: eggs.name, unitId: s.pcs, unitCode: 'PCS', quantity: '6.000' },
    ]);

    // a product no longer sold is left out
    await api(s).patch(`/products/${eggs.id}`, { status: 'INACTIVE' }).expect(200);
    const after = (
      await api(s).get(`/sales/quick-items/last-bill?customerId=${cust.id}`).expect(200)
    ).body.data;
    expect(after.lines.map((l: { productId: string }) => l.productId)).toEqual([milk.id]);

    await api(s).get('/sales/quick-items/last-bill?customerId=not-a-uuid').expect(400);
    await api(s).get('/sales/quick-items/last-bill').expect(400);
  });

  it("another shop sees nothing: not its top sellers, not its customer's last bill", async () => {
    const mine = await newShop();
    const other = await newShop();
    const p = await piece(mine, '15');
    const cust = (
      await api(mine)
        .post('/customers', { name: 'Ravi', phone: uniquePhone(), creditLimit: '5000' })
        .expect(201)
    ).body.data as { id: string };
    await bill(mine, [[p.id, '2']], cust.id);

    expect((await api(other).get('/sales/quick-items').expect(200)).body.data.items).toEqual([]);
    const stolen = (
      await api(other).get(`/sales/quick-items/last-bill?customerId=${cust.id}`).expect(200)
    ).body.data;
    expect(stolen).toEqual({ saleId: null, saleNumber: null, soldAt: null, lines: [] });
    // and a branch id of the other shop is refused outright
    await ctx
      .http()
      .get('/api/v1/sales/quick-items')
      .set('Authorization', `Bearer ${other.token}`)
      .set('x-branch-id', mine.branchId)
      .expect(403);
  });
});
