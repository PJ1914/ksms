import { randomUUID } from 'node:crypto';
import {
  IntegrationApp,
  TestSchema,
  createIntegrationApp,
  createTestSchema,
  testDbUrl,
  uniquePhone,
} from './harness';

/** Food counter (F1): menu items are sold without stock, roles and categories exist, other shops cannot reach them. */
const suite = testDbUrl() ? describe : describe.skip;
const PW = 'Str0ng-Pass!';

suite('Food counter (real database)', () => {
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
      patch: (p: string, body: object) => a(ctx.http().patch(b + p)).send(body),
    };
  };
  const register = async (businessType: string): Promise<Shop> => {
    const phone = uniquePhone();
    const res = await ctx
      .http()
      .post('/api/v1/auth/register-owner')
      .send({
        fullName: 'Owner',
        phone,
        password: PW,
        shopName: `${businessType} ${phone}`,
        deviceUid: `device-${phone}`,
        businessType,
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

  let mine: Shop;
  let other: Shop;
  let kirana: Shop;
  let units: Record<string, string>;
  let waId: string;
  let paniId: string;

  it('a FOOD shop gets the 4 groups and both roles; other shop types get neither', async () => {
    mine = await register('FOOD');
    other = await register('FOOD');
    kirana = await register('KIRANA');
    const roleNames = async (s: Shop) =>
      ((await api(s).get('/roles').expect(200)).body.data as { name: string }[]).map((r) => r.name);
    expect(await roleNames(mine)).toEqual(
      expect.arrayContaining(['Counter (food)', 'Kitchen (KOT)']),
    );
    const k = await roleNames(kirana);
    expect(k).not.toContain('Counter (food)');
    expect(k).not.toContain('Kitchen (KOT)');

    const groups = async (s: Shop) =>
      ((await api(s).get('/categories').expect(200)).body.data as { name: string }[]).map(
        (c) => c.name,
      );
    expect(await groups(mine)).toEqual(expect.arrayContaining(['Puri', 'Chaat', 'Pav', 'Extras']));
    expect(await groups(kirana)).not.toContain('Puri');

    units = Object.fromEntries(
      ((await api(mine).get('/units').expect(200)).body.data as { id: string; code: string }[]).map(
        (u) => [u.code, u.id],
      ),
    );
  });

  it('imports the 24 starter items once, with Wada Pav plate / single prices', async () => {
    const first = await api(mine).post('/food/menu/import-starter').expect(201);
    expect(first.body.data).toMatchObject({ added: 24, skipped: 0, total: 24 });
    const again = await api(mine).post('/food/menu/import-starter').expect(201);
    expect(again.body.data).toMatchObject({ added: 0, skipped: 24 });

    const menu = (await api(mine).get('/food/menu').expect(200)).body.data as {
      id: string;
      name: string;
      options: { unit: string; price: string }[];
    }[];
    expect(menu).toHaveLength(24);
    const wada = menu.find((m) => m.name === 'Wada Pav')!;
    waId = wada.id;
    expect(wada.options).toEqual(
      expect.arrayContaining([
        { unit: 'PLATE', price: '60.00' },
        { unit: 'SINGLE', price: '35.00' },
      ]),
    );
    paniId = menu.find((m) => m.name === 'Pani Puri (7 pcs)')!.id;
  });

  it('sells menu items with no stock: no stock error, no tax lines', async () => {
    const sale = await api(mine)
      .post('/sales', {
        items: [
          { productId: waId, unitId: units.PLATE, quantity: '2' },
          { productId: paniId, unitId: units.PCS, quantity: '1' },
        ],
        payments: [{ method: 'CASH', amount: '140.00' }],
      })
      .expect(201);
    expect(sale.body.data.total).toBe('140.00');
    expect(sale.body.data.taxTotal ?? '0.00').toMatch(/^0(\.00)?$/);
  });

  it('sold out and available again, in one tap', async () => {
    const off = await api(mine).patch(`/food/menu/${paniId}/availability`, { isAvailable: false });
    expect(off.status).toBe(200);
    expect(off.body.data.isAvailable).toBe(false);
    const on = await api(mine).patch(`/food/menu/${paniId}/availability`, { isAvailable: true });
    expect(on.body.data.isAvailable).toBe(true);
  });

  it('a Kitchen user cannot bill, read products or open reports', async () => {
    const kitchen = await hire(mine, 'Kitchen (KOT)');
    await api(kitchen).get('/products').expect(403);
    await api(kitchen).get('/food/menu').expect(403);
    await api(kitchen)
      .get('/reports/sales/summary')
      .expect((r) => {
        expect(r.status).toBe(403);
      });
    await api(kitchen)
      .post('/sales', {
        items: [{ productId: paniId, unitId: units.PCS, quantity: '1' }],
        payments: [{ method: 'CASH', amount: '20.00' }],
      })
      .expect(403);
  });

  it('another shop cannot read or change this shop menu', async () => {
    const o = api(other);
    expect(((await o.get('/food/menu').expect(200)).body.data as unknown[]).length).toBe(0);
    await o.patch(`/food/menu/${paniId}/availability`, { isAvailable: false }).expect(404);
  });
});
