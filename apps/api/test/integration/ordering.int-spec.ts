import { randomUUID } from 'node:crypto';
import {
  IntegrationApp,
  TestSchema,
  createIntegrationApp,
  createTestSchema,
  testDbUrl,
  uniquePhone,
} from './harness';

/** QR ordering: place, accept, kitchen, pay; prices, sold-out, cross-shop, races, retries, rate limit. */
const suite = testDbUrl() ? describe : describe.skip;
const PW = 'Str0ng-Pass!';

suite('Food ordering (real database)', () => {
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
      post: (p: string, body: object = {}, key: string | null = randomUUID()) => {
        const r = a(ctx.http().post(b + p));
        return (key ? r.set('idempotency-key', key) : r).send(body);
      },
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
  const hire = async (shop: Shop, roleName: string): Promise<Shop> => {
    const roles = (await api(shop).get('/roles').expect(200)).body.data as {
      id: string;
      name: string;
    }[];
    const phone = uniquePhone();
    const inv = await api(shop)
      .post('/invitations', {
        phone,
        roleId: roles.find((r) => r.name === roleName)!.id,
        branchIds: [shop.branchId],
      })
      .expect(201);
    const res = await ctx
      .http()
      .post('/api/v1/auth/accept-invitation')
      .send({
        code: inv.body.data.code,
        fullName: `${roleName} X`,
        password: PW,
        deviceUid: `device-${phone}`,
      })
      .expect(201);
    return { token: res.body.data.accessToken, branchId: shop.branchId };
  };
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
  const tokenOf = (link: string) => link.split('/m/')[1]!;
  const pub = {
    menu: (t: string) => ctx.http().get(`/api/v1/public/menu/${t}`),
    order: (t: string, body: object, key: string | null = randomUUID()) => {
      const r = ctx.http().post(`/api/v1/public/orders/${t}`);
      return (key ? r.set('idempotency-key', key) : r).send(body);
    },
    status: (t: string) => ctx.http().get(`/api/v1/public/orders/${t}`),
  };

  let A: Shop;
  let B: Shop;
  let counter: Shop;
  let kitchen: Shop;
  let tableA: { id: string; token: string };
  let tableB: { id: string; token: string };
  let bhajiId: string;
  let sevId: string;
  let pcsId: string;
  let bhajiOfB: string;

  it('sets up two food shops with a table each, a counter user and a kitchen user', async () => {
    A = await register();
    B = await register();
    bhajiId = await dish(A, 'Pav Bhaji', '60.00');
    sevId = await dish(A, 'Sev Puri', '40.00');
    bhajiOfB = await dish(B, 'Pav Bhaji', '60.00');
    const units = (await api(A).get('/units').expect(200)).body.data as {
      id: string;
      code: string;
    }[];
    pcsId = units.find((u) => u.code === 'PCS')!.id;

    const ta = await api(A).post('/tables', { label: 'Table 1' }).expect(201);
    tableA = { id: ta.body.data.id, token: tokenOf(ta.body.data.qrLink) };
    const tb = await api(B).post('/tables', { label: 'Table 1' }).expect(201);
    tableB = { id: tb.body.data.id, token: tokenOf(tb.body.data.qrLink) };
    counter = await hire(A, 'Counter (food)');
    kitchen = await hire(A, 'Kitchen (KOT)');
  });

  it('shows the public menu for a table token, and a plain 404 for a wrong one', async () => {
    const res = await pub.menu(tableA.token).expect(200);
    expect(res.body.data.open).toBe(true);
    expect(res.body.data.table).toBe('Table 1');
    await pub.menu('not-a-real-token-at-all-0000').expect(404);
    await pub.menu('x').expect(404);
  });

  let orderId: string;
  let statusToken: string;

  it('ignores a price sent by the customer and uses the menu price', async () => {
    const res = await pub
      .order(tableA.token, {
        payMode: 'COUNTER',
        name: 'Ravi',
        items: [{ productId: bhajiId, unitId: pcsId, quantity: '2', unitPrice: '1' }],
      })
      .expect(400); // unknown field is refused outright
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    const ok = await pub
      .order(tableA.token, {
        payMode: 'COUNTER',
        items: [{ productId: bhajiId, unitId: pcsId, quantity: '2' }],
      })
      .expect(201);
    expect(ok.body.data.total).toBe('120.00');
    expect(ok.body.data.state).toBe('AWAITING_ACCEPT');
    statusToken = ok.body.data.statusToken;
    const list = (await api(counter).get('/orders').expect(200)).body.data as { id: string }[];
    orderId = list[0]!.id;
  });

  it('repeating the same Idempotency-Key does not place a second order', async () => {
    const key = randomUUID();
    const body = {
      payMode: 'COUNTER',
      items: [{ productId: bhajiId, unitId: pcsId, quantity: '1' }],
    };
    const one = await pub.order(tableA.token, body, key).expect(201);
    const two = await pub.order(tableA.token, body, key).expect(201);
    expect(two.body.data.orderNumber).toBe(one.body.data.orderNumber);
    expect(two.body.data.statusToken).toBe(one.body.data.statusToken);
    await api(counter)
      .post(`/orders/${await orderIdByNumber(one.body.data.orderNumber)}/cancel`, {
        reason: 'test order',
      })
      .expect(200);
  });

  const orderIdByNumber = async (n: number) =>
    (
      (await api(counter).get('/orders').expect(200)).body.data as {
        id: string;
        orderNumber: number;
      }[]
    ).find((o) => o.orderNumber === n)!.id;

  it('refuses sold-out dishes and dishes of another shop', async () => {
    await ctx
      .http()
      .patch(`/api/v1/products/${sevId}/availability`)
      .set('Authorization', `Bearer ${A.token}`)
      .set('x-branch-id', A.branchId)
      .send({ isAvailable: false })
      .expect(200);
    const sold = await pub
      .order(tableA.token, {
        payMode: 'COUNTER',
        items: [{ productId: sevId, unitId: pcsId, quantity: '1' }],
      })
      .expect(409);
    expect(sold.body.error.code).toBe('SOLD_OUT');
    const other = await pub
      .order(tableA.token, {
        payMode: 'COUNTER',
        items: [{ productId: bhajiOfB, unitId: pcsId, quantity: '1' }],
      })
      .expect(422);
    expect(other.body.error.code).toBe('NOT_ON_MENU');
  });

  it('shows the customer their order by status token, and nothing for other tokens', async () => {
    const s = await pub.status(statusToken).expect(200);
    expect(s.body.data).toMatchObject({
      state: 'AWAITING_ACCEPT',
      paymentState: 'UNPAID',
      total: '120.00',
    });
    await pub.status('A'.repeat(43)).expect(404);
  });

  it('shop A staff cannot see, accept or pay shop B orders', async () => {
    const o = await pub
      .order(tableB.token, {
        payMode: 'COUNTER',
        items: [{ productId: bhajiOfB, unitId: pcsId, quantity: '1' }],
      })
      .expect(201);
    expect(o.body.data.orderNumber).toBe(1);
    const bOrders = (await api(B).get('/orders').expect(200)).body.data as { id: string }[];
    const bId = bOrders[0]!.id;
    await api(counter).post(`/orders/${bId}/accept`).expect(404);
    await api(counter).post(`/orders/${bId}/pay`, { method: 'CASH' }).expect(404);
    expect(JSON.stringify((await api(counter).get('/orders').expect(200)).body.data)).not.toContain(
      bId,
    );
  });

  it('two accepts at once: exactly one wins, the other names the winner', async () => {
    const counter2 = await hire(A, 'Counter (food)');
    const [x, y] = await Promise.all([
      api(counter).post(`/orders/${orderId}/accept`),
      api(counter2).post(`/orders/${orderId}/accept`),
    ]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    const loser = x.status === 409 ? x : y;
    expect(loser.body.error.code).toBe('ORDER_ALREADY_ACCEPTED');
    expect(loser.body.error.details.acceptedBy).toEqual(expect.any(String));
  });

  it('the kitchen sees the order without prices and moves it forward one step at a time', async () => {
    const k = (await api(kitchen).get('/kitchen/orders').expect(200)).body.data as Record<
      string,
      unknown
    >[];
    expect(k.length).toBeGreaterThan(0);
    expect(JSON.stringify(k)).not.toMatch(/price|total|Total|customer/);
    await api(kitchen).post(`/orders/${orderId}/status`, { state: 'READY' }).expect(409);
    await api(kitchen).post(`/orders/${orderId}/status`, { state: 'PREPARING' }).expect(200);
    await api(kitchen).post(`/orders/${orderId}/status`, { state: 'READY' }).expect(200);
    await api(kitchen).post(`/orders/${orderId}/status`, { state: 'SERVED' }).expect(403);
    await api(kitchen).post(`/orders/${orderId}/pay`, { method: 'CASH' }).expect(403);
    await api(kitchen).get('/orders').expect(403);
    await api(counter).post(`/orders/${orderId}/status`, { state: 'SERVED' }).expect(200);
  });

  it('paying makes one sale with the right total, and paying again with the same key makes no second sale', async () => {
    const key = randomUUID();
    const first = await api(counter)
      .post(`/orders/${orderId}/pay`, { method: 'CASH' }, key)
      .expect(200);
    expect(first.body.data.paymentState).toBe('PAID');
    const again = await api(counter)
      .post(`/orders/${orderId}/pay`, { method: 'CASH' }, key)
      .expect(200);
    const third = await api(counter).post(`/orders/${orderId}/pay`, { method: 'UPI' }).expect(200);
    expect(again.body.data.saleId).toBe(first.body.data.saleId);
    expect(third.body.data.saleId).toBe(first.body.data.saleId);
    const sale = await api(A).get(`/sales/${first.body.data.saleId}`).expect(200);
    expect(sale.body.data.total).toBe('120.00');
  });

  it('a rotated table token stops working at once', async () => {
    const r = await api(A).post(`/tables/${tableA.id}/rotate-token`).expect(200);
    await pub.menu(tableA.token).expect(404);
    await pub.menu(tokenOf(r.body.data.qrLink)).expect(200);
    tableA.token = tokenOf(r.body.data.qrLink);
  });

  it('a closed shop refuses orders, and reopens', async () => {
    await api(A).put('/ordering/open', { open: false }).expect(200);
    const closed = await pub
      .order(tableA.token, {
        payMode: 'COUNTER',
        items: [{ productId: bhajiId, unitId: pcsId, quantity: '1' }],
      })
      .expect(409);
    expect(closed.body.error.code).toBe('SHOP_CLOSED');
    expect((await pub.menu(tableA.token).expect(200)).body.data.open).toBe(false);
    await api(A).put('/ordering/open', { open: true }).expect(200);
  });

  it('limits one table to 5 orders in 10 minutes', async () => {
    const body = {
      payMode: 'COUNTER',
      items: [{ productId: bhajiId, unitId: pcsId, quantity: '1' }],
    };
    const codes: number[] = [];
    for (let i = 0; i < 8; i++) codes.push((await pub.order(tableA.token, body)).status);
    expect(codes).toContain(429);
  });
});
