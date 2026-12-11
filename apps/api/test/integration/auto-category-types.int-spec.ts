import { randomUUID } from 'node:crypto';
import {
  IntegrationApp,
  TestSchema,
  createIntegrationApp,
  createTestSchema,
  testDbUrl,
  uniquePhone,
} from './harness';

/** The automatic category sort follows the shop type: medical, agri and food shops get their own rules. */
const suite = testDbUrl() ? describe : describe.skip;
const PW = 'Str0ng-Pass!';

suite('Auto-categorization by shop type (real database)', () => {
  jest.setTimeout(600_000);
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
    return { token: res.body.data.accessToken, branchId: res.body.data.branches[0].id };
  };
  const categoryOf = async (shop: Shop, productId: string) =>
    (await api(shop).get(`/products/${productId}`).expect(200)).body.data.category?.name ?? null;

  it('a medical shop sorts a new medicine into Tablets & Capsules without being told', async () => {
    const shop = await newShop('MEDICAL');
    const m = await api(shop)
      .post('/pharmacy/medicines', {
        name: 'Dolo 650 Tablet',
        genericName: 'Paracetamol',
        form: 'TABLET',
        packQuantity: 15,
        schedule: 'NONE',
      })
      .expect(201);
    expect(await categoryOf(shop, m.body.data.id)).toBe('Tablets & Capsules');
  });

  it('an agri shop sorts a new product into Chemical Fertilizers', async () => {
    const shop = await newShop('AGRI');
    const p = await api(shop)
      .post('/agri/products', {
        name: 'Urea 45 kg',
        kind: 'FERTILIZER',
        baseUnit: 'KG',
        packUnit: 'BAG',
        packQuantity: '45',
      })
      .expect(201);
    expect(await categoryOf(shop, p.body.data.id)).toBe('Chemical Fertilizers');
  });

  it('the Sort button groups a food shop’s uncategorized items by its rules, creating the groups', async () => {
    const shop = await newShop('FOOD');
    const units = (await api(shop).get('/units').expect(200)).body.data as {
      id: string;
      code: string;
    }[];
    const pcs = units.find((u) => u.code === 'PCS')!.id;
    const make = async (name: string, extra: object = {}) =>
      (
        await api(shop)
          .post('/products', {
            name,
            type: 'COUNT',
            baseUnitId: pcs,
            prices: [{ unitId: pcs, quantity: '1', price: '40.00' }],
            ...extra,
          })
          .expect(201)
      ).body.data.id as string;
    const chai = await make('Masala Chai', { kind: 'MENU_ITEM', isVeg: true });
    const biryani = await make('Chicken Biryani', { kind: 'MENU_ITEM', isVeg: false });
    const oil = await make('Sunflower Oil 1L');
    const odd = await make('Chef Special Zzz', { kind: 'MENU_ITEM' });

    const res = await api(shop).post('/categories/auto-assign', {}).expect(200);
    expect(res.body.data.updated).toBe(3);
    expect(await categoryOf(shop, chai)).toBe('Beverages');
    expect(await categoryOf(shop, biryani)).toBe('Biryani & Rice');
    expect(await categoryOf(shop, oil)).toBe('Oils & Ghee');
    expect(await categoryOf(shop, odd)).toBeNull();
  });

  it('a kirana shop is unchanged: fertilizer names stay uncategorized, soap is sorted', async () => {
    const shop = await newShop('KIRANA');
    const units = (await api(shop).get('/units').expect(200)).body.data as {
      id: string;
      code: string;
    }[];
    const pcs = units.find((u) => u.code === 'PCS')!.id;
    const make = async (name: string) =>
      (
        await api(shop)
          .post('/products', { name, type: 'COUNT', baseUnitId: pcs, autoCategorize: true })
          .expect(201)
      ).body.data.id as string;
    expect(await categoryOf(shop, await make('Urea 45kg Bag'))).toBeNull();
    expect(await categoryOf(shop, await make('Santoor Soap'))).toBe('Bath Soaps');
  });
});
