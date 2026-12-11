import { getData, query } from '@/api/client';
import { isNetworkFailure } from '@/sync/backoff';
import { setMeta } from '@/sync/cache-store';
import { savedKeyFor, searchSaved, type CatalogueArea } from './saved-search';
import type { SqlDb } from '@/sync/db';
import type { MedicineHit } from './types';

/** Saves the shop's whole medicine list on the phone so a search still works without a connection. */
export async function refreshCatalogue(
  db: SqlDb | null,
  area: CatalogueArea = 'pharmacy',
): Promise<number> {
  if (!db) return 0;
  const rows = await getData<MedicineHit[]>(`/${area}/catalogue`);
  await setMeta(db, savedKeyFor(area), JSON.stringify(rows));
  return rows.length;
}

/** Online search; when the server cannot be reached, the saved list answers and `offline` is true. */
export async function searchMedicines(
  db: SqlDb | null,
  q: string,
  limit: number,
  area: CatalogueArea = 'pharmacy',
): Promise<{ hits: MedicineHit[]; offline: boolean }> {
  try {
    return {
      hits: await getData<MedicineHit[]>(`/${area}/search${query({ q, limit })}`),
      offline: false,
    };
  } catch (e) {
    // the server answered "no such page": it is running an older version without the pharmacy search
    if ((e as { status?: number }).status === 404) {
      throw new Error(
        `The server does not have the ${area} update yet. Ask your admin to redeploy the server.`,
        { cause: e },
      );
    }
    if (!isNetworkFailure(e)) throw e;
    return { hits: await searchSaved(db, q, limit, area), offline: true };
  }
}
