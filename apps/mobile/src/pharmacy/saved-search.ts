import { getMeta } from '@/sync/cache-store';
import type { SqlDb } from '@/sync/db';
import type { MedicineHit } from './types';

export const SAVED_KEY = 'pharmacy_catalogue';

/** Searches the saved list by brand, salt or SKU (what the server search does, minus live stock). */
export async function searchSaved(
  db: SqlDb | null,
  q: string,
  limit: number,
): Promise<MedicineHit[]> {
  if (!db) return [];
  const raw = await getMeta(db, SAVED_KEY);
  if (!raw) return [];
  const needle = q.trim().toLowerCase();
  const rows = JSON.parse(raw) as MedicineHit[];
  return rows
    .filter(
      (m) =>
        m.name.toLowerCase().includes(needle) ||
        (m.genericName ?? '').toLowerCase().includes(needle) ||
        m.sku.toLowerCase().includes(needle),
    )
    .slice(0, limit);
}
