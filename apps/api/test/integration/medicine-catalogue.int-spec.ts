import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import {
  IntegrationApp,
  TestSchema,
  createIntegrationApp,
  createTestSchema,
  testDbUrl,
  uniquePhone,
} from './harness';

/** Shared medicine catalogue (ADR-002): read-only reference data, search, schedule suggestions, tenant safety. */
const suite = testDbUrl() ? describe : describe.skip;
const PW = 'Str0ng-Pass!';

suite('Medicine catalogue (real database)', () => {
  jest.setTimeout(600_000);
  let db: TestSchema;
  let ctx: IntegrationApp;

  /** Loads a few medicines the way the import command does: one transaction with the import switch on. */
  async function seed() {
    const c = new Client({ connectionString: db.url });
    await c.connect();
    try {
      await c.query(`SET search_path TO "${db.schema}"`);
      await c.query('BEGIN');
      await c.query(`SET LOCAL ksms.catalogue_import = 'on'`);
      await c.query(`
        INSERT INTO medicine_catalogue_companies (id, name) VALUES (1, 'Micro Labs Ltd'), (2, 'Glaxo SmithKline Pharmaceuticals Ltd'), (3, 'Torrent Pharmaceuticals Ltd');
        INSERT INTO medicine_catalogue_packs (id, label, container, quantity, unit) VALUES
          (1, 'strip of 15 tablets', 'strip', 15, 'tablets'), (2, 'strip of 10 tablets', 'strip', 10, 'tablets'),
          (3, 'tube of 20 gm cream', 'tube', 20, 'gm cream');
        INSERT INTO medicine_catalogue_substances (id, name) VALUES (1, 'Paracetamol'), (2, 'Amoxycillin'), (3, 'Clavulanic Acid'), (4, 'Alprazolam'), (5, 'Betamethasone');
        INSERT INTO medicine_catalogue_compositions (id, text, incomplete) VALUES
          (1, 'Paracetamol (650mg)', false), (2, 'Amoxycillin (500mg) + Clavulanic Acid (125mg)', true),
          (3, 'Alprazolam (0.25mg)', false), (4, 'Betamethasone (0.1% w/w)', false);
        INSERT INTO medicine_catalogue_composition_substances (composition_id, position, substance_id, strength) VALUES
          (1, 0, 1, '650mg'), (2, 0, 2, '500mg'), (2, 1, 3, '125mg'), (3, 0, 4, '0.25mg'), (4, 0, 5, '0.1%w/w');
        INSERT INTO medicine_catalogue (id, source, source_id, name, company_id, composition_id, pack_id, form, dosage_form, pack_quantity, topical, discontinued) VALUES
          (1, 'test', '1', 'Dolo-650 Tablet', 1, 1, 1, 'TABLET', 'Tablet', 15, false, false),
          (2, 'test', '2', 'Augmentin 625 Duo Tablet', 2, 2, 2, 'TABLET', 'Tablet', 10, false, false),
          (3, 'test', '3', 'Alprax 0.25 Tablet', 3, 3, 2, 'TABLET', 'Tablet', 10, false, false),
          (4, 'test', '4', 'Betnovate Cream', 2, 4, 3, 'OINTMENT', 'Cream', NULL, true, false),
          (5, 'test', '5', 'Dolo 500 Old Tablet', 1, 1, 2, 'TABLET', 'Tablet', 10, false, true);
      `);
      await c.query('COMMIT');
    } finally {
      await c.end();
    }
  }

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
  const newShop = async (businessType?: string): Promise<Shop> => {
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
        ...(businessType ? { businessType } : {}),
      })
      .expect(201);
    return { token: res.body.data.accessToken, branchId: res.body.data.branches[0].id };
  };
  const get = (shop: Shop, path: string) =>
    ctx
      .http()
      .get(`/api/v1${path}`)
      .set('Authorization', `Bearer ${shop.token}`)
      .set('x-branch-id', shop.branchId);

  let medical: Shop;
  let other: Shop;

  it('is empty until the import runs, and the app cannot write to it', async () => {
    medical = await newShop('MEDICAL');
    other = await newShop('MEDICAL');
    expect((await get(medical, '/medicine-catalogue/search?q=dolo').expect(200)).body.data).toEqual(
      [],
    );
    await expect(
      ctx.prisma.$executeRawUnsafe(
        `INSERT INTO medicine_catalogue_companies (name) VALUES ('Sneaky Ltd')`,
      ),
    ).rejects.toThrow(/read-only/);
    await seed();
    await expect(
      ctx.prisma.$executeRawUnsafe(`UPDATE medicine_catalogue SET name = 'x' WHERE id = 1`),
    ).rejects.toThrow(/read-only/);
    await expect(
      ctx.prisma.$executeRawUnsafe(`DELETE FROM medicine_catalogue WHERE id = 1`),
    ).rejects.toThrow(/read-only/);
  });

  it('finds a brand ignoring spaces and hyphens, with company, salt, pack and no prices', async () => {
    const r = (await get(medical, '/medicine-catalogue/search?q=dolo%20650').expect(200)).body.data;
    expect(r[0]).toMatchObject({
      name: 'Dolo-650 Tablet',
      company: 'Micro Labs Ltd',
      form: 'TABLET',
      packQuantity: 15,
      packLabel: 'strip of 15 tablets',
      genericName: 'Paracetamol',
      strength: '650mg',
      scheduleSuggestion: null,
      inShop: false,
      discontinued: false,
    });
    expect(JSON.stringify(r)).not.toMatch(/price|mrp|batch|expiry/i);
  });

  it('prefix matches first, discontinued last, and fewer than 3 letters returns nothing', async () => {
    const r = (await get(medical, '/medicine-catalogue/search?q=dolo').expect(200)).body.data;
    expect(r.map((m: { name: string }) => m.name)).toEqual([
      'Dolo-650 Tablet',
      'Dolo 500 Old Tablet',
    ]);
    expect(r[1].discontinued).toBe(true);
    expect((await get(medical, '/medicine-catalogue/search?q=do').expect(200)).body.data).toEqual(
      [],
    );
  });

  it('finds medicines by salt and suggests the strictest schedule', async () => {
    const amox = (await get(medical, '/medicine-catalogue/search?q=amoxy').expect(200)).body.data;
    expect(amox).toHaveLength(1);
    expect(amox[0]).toMatchObject({
      name: 'Augmentin 625 Duo Tablet',
      genericName: 'Amoxycillin + Clavulanic Acid',
      strength: '500mg + 125mg',
      compositionIncomplete: true,
      scheduleSuggestion: { schedule: 'H', basis: 'LISTED' },
    });
    const alprax = (await get(medical, '/medicine-catalogue/search?q=alpraz').expect(200)).body
      .data;
    expect(alprax[0].scheduleSuggestion).toMatchObject({ schedule: 'H1', basis: 'LISTED' });
    const cream = (await get(medical, '/medicine-catalogue/search?q=betnovate').expect(200)).body
      .data;
    expect(cream[0]).toMatchObject({ form: 'OINTMENT', topical: true, packQuantity: null });
  });

  it('marks what this shop already has; another shop is not affected (cross-tenant)', async () => {
    await ctx
      .http()
      .post('/api/v1/pharmacy/medicines')
      .set('Authorization', `Bearer ${medical.token}`)
      .set('x-branch-id', medical.branchId)
      .set('idempotency-key', randomUUID())
      .send({
        name: 'Dolo-650 Tablet',
        genericName: 'Paracetamol',
        form: 'TABLET',
        packQuantity: 15,
      })
      .expect(201);
    const mine = (await get(medical, '/medicine-catalogue/search?q=dolo650').expect(200)).body.data;
    expect(mine[0].inShop).toBe(true);
    const theirs = (await get(other, '/medicine-catalogue/search?q=dolo650').expect(200)).body.data;
    expect(theirs[0].inShop).toBe(false);
  });

  it('status, one medicine, 404 and auth', async () => {
    const s = (await get(medical, '/medicine-catalogue/status').expect(200)).body.data;
    expect(s.medicines).toBe(5);
    expect(s.available).toBe(true);
    expect((await get(medical, '/medicine-catalogue/2').expect(200)).body.data.name).toBe(
      'Augmentin 625 Duo Tablet',
    );
    await get(medical, '/medicine-catalogue/999').expect(404);
    await ctx.http().get('/api/v1/medicine-catalogue/search?q=dolo').expect(401);
  });
});
