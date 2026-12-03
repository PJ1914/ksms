import type { SqlDb } from '@/sync/db';
import { searchSaved } from './saved-search';

/** A tiny stand-in for the phone's database: one saved value. */
const dbWith = (value: string | null): SqlDb =>
  ({ getFirstAsync: async () => (value === null ? null : { value }) }) as unknown as SqlDb;

const med = (name: string, genericName: string, sku: string) => ({
  id: sku,
  name,
  genericName,
  sku,
});

describe('offline medicine search', () => {
  const saved = JSON.stringify([
    med('Crocin 650', 'Paracetamol', 'CRO1'),
    med('Dolo 650', 'Paracetamol', 'DOL1'),
    med('Azithral 500', 'Azithromycin', 'AZI1'),
  ]);

  it('finds every brand of a salt', async () => {
    const r = await searchSaved(dbWith(saved), 'paracet', 10);
    expect(r.map((m) => m.name)).toEqual(['Crocin 650', 'Dolo 650']);
  });

  it('matches brand and SKU, ignoring case', async () => {
    expect((await searchSaved(dbWith(saved), 'AZITHRAL', 10)).length).toBe(1);
    expect((await searchSaved(dbWith(saved), 'dol1', 10)).length).toBe(1);
  });

  it('suggests from the first letter: names that start with it, then salts that start with it', async () => {
    expect((await searchSaved(dbWith(saved), 'c', 10)).map((m) => m.name)).toEqual(['Crocin 650']);
    // "d" matches Dolo by brand only; the salt Paracetamol does not start with d
    expect((await searchSaved(dbWith(saved), 'd', 10)).map((m) => m.name)).toEqual(['Dolo 650']);
    // "p" finds both brands through their salt, A to Z
    expect((await searchSaved(dbWith(saved), 'p', 10)).map((m) => m.name)).toEqual([
      'Crocin 650',
      'Dolo 650',
    ]);
  });

  it('respects the limit and an empty copy', async () => {
    expect((await searchSaved(dbWith(saved), '650', 1)).length).toBe(1);
    expect(await searchSaved(dbWith(null), 'para', 10)).toEqual([]);
    expect(await searchSaved(null, 'para', 10)).toEqual([]);
  });
});
