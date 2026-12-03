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
 * What the phone's Home adds to the dashboard: the day's mood, the last 7 days, recent bills (with the lines for the
 * pictures) and the buying prices still missing. Real PostgreSQL.
 */
const suite = testDbUrl() ? describe : describe.skip;
const PW = 'Str0ng-Pass!';

suite('Home insights (real database)', () => {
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
  const api = (token: string, branchId: string) => {
    const a = <T extends { set(k: string, v: string): T }>(r: T) =>
      r.set('Authorization', `Bearer ${token}`).set('x-branch-id', branchId);
    return {
      get: (p: string) => a(ctx.http().get(`/api/v1${p}`)),
      post: (p: string, body: object) =>
        a(ctx.http().post(`/api/v1${p}`))
          .set('idempotency-key', randomUUID())
          .send(body),
    };
  };
  const newShop = async (): Promise<Shop & { api: ReturnType<typeof api> }> => {
    const phone = uniquePhone();
    const x = (
      await ctx
        .http()
        .post('/api/v1/auth/register-owner')
        .send({
          fullName: 'Owner',
          phone,
          password: PW,
          shopName: `Shop ${phone}`,
          deviceUid: `device-${phone}`,
        })
        .expect(201)
    ).body.data;
    const a = api(x.accessToken, x.branches[0].id);
    const units = (await a.get('/units').expect(200)).body.data as { id: string; code: string }[];
    return {
      token: x.accessToken,
      branchId: x.branches[0].id,
      pcs: units.find((u) => u.code === 'PCS')!.id,
      api: a,
    };
  };
  let n = 0;
  const item = async (s: Shop & { api: ReturnType<typeof api> }, price: string, stocked = true) => {
    const p = (
      await s.api
        .post('/products', {
          name: `Item ${++n}`,
          type: 'COUNT',
          baseUnitId: s.pcs,
          prices: [{ unitId: s.pcs, price }],
        })
        .expect(201)
    ).body.data as { id: string; name: string };
    if (stocked) {
      await s.api
        .post('/inventory/opening-stock', {
          productId: p.id,
          unitId: s.pcs,
          quantity: '100',
          unitCost: '5',
        })
        .expect(201);
    }
    return p;
  };
  const sell = async (
    s: Shop & { api: ReturnType<typeof api> },
    ids: string[],
    how: 'CASH' | 'UPI' | 'KHATA',
    customerId?: string,
  ) => {
    const items = ids.map((productId) => ({ productId, unitId: s.pcs, quantity: '1' }));
    const preview = (
      await s.api
        .post('/sales/preview', { items, ...(customerId ? { customerId } : {}) })
        .expect(200)
    ).body.data as { total: string };
    return (
      await s.api
        .post('/sales', {
          items,
          ...(customerId ? { customerId } : {}),
          payments: how === 'KHATA' ? [] : [{ method: how, amount: preview.total }],
        })
        .expect(201)
    ).body.data as { id: string; saleNumber: string; total: string };
  };
  const insights = async (a: ReturnType<typeof api>) =>
    (await a.get('/reports/home-insights').expect(200)).body.data;

  it('a new shop: the day has not opened, the week is empty, nothing is missing', async () => {
    const s = await newShop();
    const r = await insights(s.api);
    expect(r).toMatchObject({
      mood: 'open',
      basis: 'sales',
      changePercent: null,
      missingCosts: 0,
      recentBills: [],
    });
    expect(r.week).toHaveLength(7);
    expect(r.week.every((d: { netSales: string }) => d.netSales === '0.00')).toBe(true);
    expect(r.week[6].date).toBe(r.date); // today is the last bar
  });

  it('recent bills are newest first with how they were paid and the lines for the pictures', async () => {
    const s = await newShop();
    const [a, b, c, d] = [
      await item(s, '10'),
      await item(s, '20'),
      await item(s, '30'),
      await item(s, '40'),
    ];
    const cust = (
      await s.api
        .post('/customers', { name: 'Lakshmi', phone: uniquePhone(), creditLimit: '5000' })
        .expect(201)
    ).body.data as { id: string };

    const first = await sell(s, [a.id], 'CASH');
    const second = await sell(s, [b.id, c.id], 'KHATA', cust.id);
    const third = await sell(s, [a.id, b.id, c.id, d.id], 'UPI');

    const r = await insights(s.api);
    expect(r.recentBills.map((x: { id: string }) => x.id)).toEqual([third.id, second.id, first.id]);
    expect(r.recentBills[0]).toMatchObject({
      saleNumber: third.saleNumber,
      customerName: null,
      total: third.total,
      paidHow: 'UPI',
      itemCount: 4,
    });
    expect(r.recentBills[0].items).toHaveLength(3); // only the first three lines
    expect(r.recentBills[0].items[0]).toEqual({ name: a.name, category: null });
    expect(r.recentBills[1]).toMatchObject({
      customerName: 'Lakshmi',
      paidHow: 'KHATA',
      itemCount: 2,
    });
    expect(r.recentBills[2]).toMatchObject({ paidHow: 'CASH', itemCount: 1 });

    // a cancelled bill disappears from the strip
    await s.api.post(`/sales/${third.id}/cancel`, { reason: 'wrong customer' }).expect(200);
    const after = await insights(s.api);
    expect(after.recentBills.map((x: { id: string }) => x.id)).toEqual([second.id, first.id]);
  });

  it('the last bar is today and equals the sales report; no history yet, so the day is steady', async () => {
    const s = await newShop();
    const a = await item(s, '100');
    await sell(s, [a.id], 'CASH');
    await sell(s, [a.id], 'CASH');

    const r = await insights(s.api);
    const report = (
      await s.api.get(`/reports/sales/summary?from=${r.date}&to=${r.date}`).expect(200)
    ).body.data;
    expect(r.week[6]).toEqual({ date: r.date, netSales: report.totals.netSales });
    expect(r.week[6].netSales).not.toBe('0.00');
    // yesterday had nothing at this time, so there is nothing to compare with
    expect(r.mood).toBe('steady');
    expect(r.changePercent).toBeNull();
  });

  it('missing buying prices counts the same products as the Fix buying prices list', async () => {
    const s = await newShop();
    await item(s, '10'); // stocked at cost 5
    await item(s, '10', false); // never stocked: no cost yet
    await item(s, '10', false);
    const listed = (await s.api.get('/inventory/balances?costMissing=true').expect(200)).body.meta
      .total;
    const r = await insights(s.api);
    expect(r.missingCosts).toBe(2);
    expect(r.missingCosts).toBe(listed);
  });

  it('a cashier sees the bills but no money figures and no cost nudge', async () => {
    const s = await newShop();
    const a = await item(s, '10');
    await sell(s, [a.id], 'CASH');
    const roles = (await s.api.get('/roles').expect(200)).body.data as {
      id: string;
      name: string;
    }[];
    const phone = uniquePhone();
    const inv = await s.api
      .post('/invitations', {
        phone,
        roleId: roles.find((r) => r.name === 'Cashier')!.id,
        branchIds: [s.branchId],
      })
      .expect(201);
    const joined = await ctx
      .http()
      .post('/api/v1/auth/accept-invitation')
      .send({
        code: inv.body.data.code,
        fullName: 'Cashier X',
        password: PW,
        deviceUid: `device-${phone}`,
      })
      .expect(201);
    const cashier = api(joined.body.data.accessToken, s.branchId);
    const r = await insights(cashier);
    expect(r).toMatchObject({ basis: 'bills', week: null, missingCosts: null });
    expect(r.recentBills).toHaveLength(1);
    expect(r.mood).toBe('steady'); // there was a bill today, and nothing yesterday to compare with
  });

  it('another shop sees nothing of this shop', async () => {
    const mine = await newShop();
    const other = await newShop();
    const a = await item(mine, '10');
    await sell(mine, [a.id], 'CASH');
    await item(mine, '10', false);

    const r = await insights(other.api);
    expect(r).toMatchObject({ mood: 'open', recentBills: [], missingCosts: 0 });
    expect(r.week.every((d: { netSales: string }) => d.netSales === '0.00')).toBe(true);
    // and another shop's branch is refused outright
    await ctx
      .http()
      .get('/api/v1/reports/home-insights')
      .set('Authorization', `Bearer ${other.token}`)
      .set('x-branch-id', mine.branchId)
      .expect(403);
  });
});
