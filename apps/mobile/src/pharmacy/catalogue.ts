/**
 * The shared medicine list (API /medicine-catalogue, ADR-002): brand, company, salts, strength, form and pack.
 * No prices, batches or expiry. A picked medicine is COPIED into the shop's own medicines.
 */

export type Schedule = 'NONE' | 'G' | 'H' | 'H1' | 'C' | 'X';
export type MedicineForm = 'TABLET' | 'CAPSULE' | 'SYRUP' | 'INJECTION' | 'OINTMENT' | 'OTHER';

export interface CatalogueMedicine {
  id: number;
  name: string;
  company: string | null;
  form: MedicineForm;
  dosageForm: string | null;
  packLabel: string | null;
  packQuantity: number | null;
  salts: { name: string; strength: string | null }[];
  genericName: string | null;
  strength: string | null;
  compositionIncomplete: boolean;
  topical: boolean;
  discontinued: boolean;
  scheduleSuggestion: {
    schedule: 'H' | 'H1' | 'X';
    basis: 'LISTED' | 'CLASS';
    source: string;
  } | null;
  inShop: boolean;
}

/** Letters and digits typed (spaces and hyphens ignored): the server needs 3 to search. */
export const CATALOGUE_MIN = 3;
export const catalogueReady = (q: string) =>
  q.toLowerCase().replace(/[^a-z0-9]+/g, '').length >= CATALOGUE_MIN;

export const searchPath = (q: string, limit = 12) =>
  `/medicine-catalogue/search?q=${encodeURIComponent(q.trim())}&limit=${limit}`;

/** One line under a result: "Micro Labs Ltd · strip of 15 tablets". */
export const subtitle = (m: CatalogueMedicine) =>
  [m.company, m.packLabel].filter(Boolean).join(' · ');

/** Salts with strengths: "Amoxycillin 500mg + Clavulanic Acid 125mg". */
export const saltLine = (m: CatalogueMedicine) =>
  m.salts.map((s) => (s.strength ? `${s.name} ${s.strength}` : s.name)).join(' + ');

/** What to tell the shop about the schedule of a picked medicine. Never silently "no schedule". */
export function scheduleAdvice(m: CatalogueMedicine): string {
  const s = m.scheduleSuggestion;
  if (!s) {
    return 'Not on the official H / H1 / X lists we have. Check the pack for the Rx symbol or a Schedule warning and choose below.';
  }
  const why =
    s.basis === 'CLASS'
      ? `${s.source.replace(/^Schedule \w+ /, '')} is in Schedule ${s.schedule}`
      : `${s.source.replace(/^Schedule \w+: /, '')} is in Schedule ${s.schedule}`;
  const topical =
    m.topical && s.schedule === 'H'
      ? ' External-use packs are often exempt unless they contain a steroid.'
      : '';
  return `Suggested: Schedule ${s.schedule} (${why}). Confirm it on the pack.${topical}`;
}

/** A row for POST /pharmacy/medicines/import, within that endpoint's limits. */
export function toImportRow(m: CatalogueMedicine, schedule: Schedule) {
  const counted = m.form === 'TABLET' || m.form === 'CAPSULE';
  const generic = (m.genericName ?? '').trim();
  return {
    name: m.name.slice(0, 150),
    // the salt is required; without one the brand name stands in (the shop can edit it later)
    genericName: (generic.length >= 2 ? generic : m.name).slice(0, 160),
    form: m.form,
    schedule,
    ...(m.strength ? { strength: m.strength.slice(0, 60) } : {}),
    ...(m.company ? { manufacturer: m.company.slice(0, 120) } : {}),
    ...(m.dosageForm ? { dosageForm: m.dosageForm.slice(0, 60) } : {}),
    ...(m.packLabel ? { packSize: m.packLabel.slice(0, 60) } : {}),
    ...(counted && m.packQuantity ? { packQuantity: m.packQuantity } : {}),
  };
}
