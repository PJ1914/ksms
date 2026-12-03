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
  const match = (text: string) =>
    needle.length === 1 ? text.startsWith(needle) : text.includes(needle);
  const rank = (m: MedicineHit) =>
    m.name.toLowerCase().startsWith(needle)
      ? 0
      : (m.genericName ?? '').toLowerCase().startsWith(needle)
        ? 1
        : 2;
  return rows
    .filter(
      (m) =>
        match(m.name.toLowerCase()) ||
        match((m.genericName ?? '').toLowerCase()) ||
        (needle.length > 1 && m.sku.toLowerCase().includes(needle)),
    )
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
    .slice(0, limit);
}
