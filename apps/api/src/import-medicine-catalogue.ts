import 'dotenv/config';
import fs from 'node:fs';
import { Client } from 'pg';
import {
  companyKey,
  compositionOf,
  dosageFormOf,
  formOf,
  isTopical,
  type CatalogueForm,
  type Pack,
  parsePack,
  tidy,
} from './modules/medicine-catalogue/domain/clean';
import { scheduleForComposition } from './modules/medicine-catalogue/domain/schedules';

/**
 * Loads the shared medicine catalogue from a CSV (docs/architecture/MEDICINE_CATALOGUE.md section 6).
 * Never runs at app start. Idempotent: rows are keyed by (source, source id), so running it again updates in
 * place, and rows missing from a newer file are removed.
 *
 *   pnpm --filter @ksms/api build
 *   pnpm --filter @ksms/api catalogue:import -- --file /path/updated_indian_medicine_data.csv --dry-run
 *   pnpm --filter @ksms/api catalogue:import -- --file /path/updated_indian_medicine_data.csv --confirm
 *
 * Options: --dry-run (clean and report only, no database), --confirm (required to write),
 * --report out.json (write the full report), --source code (default imd, kept short because it is stored on every row).
 * Writes use DIRECT_URL (falls back to DATABASE_URL). The CSV is never committed to git.
 */

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const flag = (name: string) => process.argv.includes(`--${name}`);

/** Minimal RFC 4180 parser: quoted fields may hold commas, quotes ("") and newlines. */
export function* parseCsv(text: string): Generator<string[]> {
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') yield row;
      row = [];
    } else field += ch;
  }
  if (field !== '' || row.length) {
    row.push(field);
    yield row;
  }
}

interface Clean {
  sourceId: string;
  name: string;
  companyKey: string | null;
  pack: Pack | null;
  salts: { key: string; strength: string | null }[];
  incomplete: boolean;
  form: CatalogueForm;
  dosageForm: string;
  packQuantity: number | null;
  topical: boolean;
  discontinued: boolean;
}

/** The most common spelling of each key. */
function winners(counts: Map<string, Map<string, number>>): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, spellings] of counts) {
    let best = '';
    let n = -1;
    for (const [s, c] of spellings) if (c > n || (c === n && s < best)) [best, n] = [s, c];
    out.set(key, best);
  }
  return out;
}
const bump = (m: Map<string, Map<string, number>>, key: string, value: string) => {
  const inner = m.get(key) ?? new Map<string, number>();
  inner.set(value, (inner.get(value) ?? 0) + 1);
  m.set(key, inner);
};

function clean(file: string) {
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const rows = parseCsv(text);
  const header = rows.next().value as string[] | undefined;
  if (!header) throw new Error('The CSV is empty');
  const col = (name: string) => {
    const i = header.findIndex((h) => h.trim().toLowerCase() === name.toLowerCase());
    if (i < 0) throw new Error(`The CSV has no "${name}" column`);
    return i;
  };
  const C = {
    id: col('id'),
    name: col('name'),
    discontinued: col('Is_discontinued'),
    company: col('manufacturer_name'),
    pack: col('pack_size_label'),
    short1: col('short_composition1'),
    short2: col('short_composition2'),
    full: col('salt_composition'),
  };

  const report = {
    rowsRead: 0,
    kept: 0,
    skippedNoName: 0,
    duplicatesDropped: 0,
    whitespaceFixed: { name: 0, company: 0, composition: 0 },
    nonAsciiNames: 0,
    companies: { spellings: 0, merged: 0 },
    packsUnparsed: [] as string[],
    forms: {} as Record<string, number>,
    compositionFromFull: 0,
    compositionIncomplete: 0,
    noSalts: 0,
    discontinued: 0,
    namesOver150: [] as string[],
    scheduleSuggestions: { X: 0, H1: 0, H: 0, none: 0, classBased: 0 },
  };

  const companySpellings = new Map<string, Map<string, number>>();
  const saltSpellings = new Map<string, Map<string, number>>();
  const seen = new Set<string>();
  const out: Clean[] = [];

  for (const r of rows) {
    report.rowsRead++;
    const rawName = r[C.name] ?? '';
    const name = tidy(rawName);
    if (name.length < 2) {
      report.skippedNoName++;
      continue;
    }
    if (rawName !== name) report.whitespaceFixed.name++;
    if (/[^\x20-\x7E]/.test(rawName)) report.nonAsciiNames++;
    const rawCompany = r[C.company] ?? '';
    const company = tidy(rawCompany);
    if (rawCompany !== company) report.whitespaceFixed.company++;
    const ck = company ? companyKey(company) : null;
    const pack = parsePack(r[C.pack] ?? '');
    if (pack && !pack.container) report.packsUnparsed.push(pack.label);

    const dedupe = `${name.toLowerCase()}|${ck ?? ''}|${pack?.label ?? ''}`;
    if (seen.has(dedupe)) {
      report.duplicatesDropped++;
      continue;
    }
    seen.add(dedupe);

    const full = r[C.full] ?? '';
    const s1 = r[C.short1] ?? '';
    const s2 = r[C.short2] ?? '';
    if (s1 !== tidy(s1) || s2 !== tidy(s2) || full !== tidy(full))
      report.whitespaceFixed.composition++;
    const comp = compositionOf(full, s1, s2);
    if (tidy(full)) report.compositionFromFull++;
    if (comp.incomplete) report.compositionIncomplete++;
    if (comp.salts.length === 0) report.noSalts++;

    if (ck) bump(companySpellings, ck, company);
    for (const s of comp.salts) bump(saltSpellings, s.name.toLowerCase(), s.name);

    const form = formOf(pack, name);
    const qty = pack?.quantity ? Number(pack.quantity) : NaN;
    const discontinued = (r[C.discontinued] ?? '').trim().toUpperCase() === 'TRUE';
    if (discontinued) report.discontinued++;
    if (name.length > 150) report.namesOver150.push(name);
    report.forms[form] = (report.forms[form] ?? 0) + 1;

    out.push({
      sourceId: (r[C.id] ?? '').trim() || String(report.rowsRead),
      name,
      companyKey: ck,
      pack,
      salts: comp.salts.map((s) => ({ key: s.name.toLowerCase(), strength: s.strength })),
      incomplete: comp.incomplete,
      form,
      dosageForm: dosageFormOf(pack, form),
      packQuantity:
        (form === 'TABLET' || form === 'CAPSULE') &&
        Number.isInteger(qty) &&
        qty >= 1 &&
        qty <= 1000
          ? qty
          : null,
      topical: isTopical(pack),
      discontinued,
    });
  }

  const companyName = winners(companySpellings);
  const saltName = winners(saltSpellings);
  report.companies.spellings = [...companySpellings.values()].reduce((n, m) => n + m.size, 0);
  report.companies.merged = report.companies.spellings - companyName.size;
  report.kept = out.length;

  // canonical composition text, using the canonical salt spellings
  const compositionText = (c: Clean) =>
    c.salts
      .map((s) => {
        const n = saltName.get(s.key) ?? s.key;
        return s.strength ? `${n} (${s.strength})` : n;
      })
      .join(' + ');
  for (const c of out) {
    const m = scheduleForComposition(
      c.salts.map((s) => saltName.get(s.key) ?? s.key),
      c.form,
    );
    if (!m) report.scheduleSuggestions.none++;
    else {
      report.scheduleSuggestions[m.schedule]++;
      if (m.basis === 'CLASS') report.scheduleSuggestions.classBased++;
    }
  }
  return { out, report, companyName, saltName, compositionText };
}

async function write(data: ReturnType<typeof clean>, source: string) {
  const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  if (!url) throw new Error('Set DIRECT_URL (or DATABASE_URL)');
  const host = new URL(url).host;
  console.log(`Writing to ${host} ...`);
  const db = new Client({ connectionString: url });
  await db.connect();
  const { out, companyName, saltName, compositionText } = data;
  try {
    await db.query('BEGIN');
    await db.query(`SET LOCAL ksms.catalogue_import = 'on'`);
    await db.query(`SET LOCAL statement_timeout = 0`);

    // lookups: insert what is new, then read every id
    const companies = [...new Set(companyName.values())];
    await db.query(
      `INSERT INTO medicine_catalogue_companies (name) SELECT unnest($1::text[]) ON CONFLICT (name) DO NOTHING`,
      [companies],
    );
    const companyId = new Map<string, number>(
      (
        await db.query<{ id: number; name: string }>(
          `SELECT id, name FROM medicine_catalogue_companies WHERE name = ANY($1::text[])`,
          [companies],
        )
      ).rows.map((r) => [r.name, r.id]),
    );

    const packs = new Map<string, Pack>();
    for (const c of out) if (c.pack) packs.set(c.pack.label, c.pack);
    const pl = [...packs.values()];
    await db.query(
      `INSERT INTO medicine_catalogue_packs (label, container, quantity, unit)
       SELECT * FROM unnest($1::text[], $2::text[], $3::numeric[], $4::text[])
       ON CONFLICT (label) DO NOTHING`,
      [
        pl.map((p) => p.label),
        pl.map((p) => p.container),
        pl.map((p) => p.quantity),
        pl.map((p) => p.unit),
      ],
    );
    const packId = new Map<string, number>(
      (
        await db.query<{ id: number; label: string }>(
          `SELECT id, label FROM medicine_catalogue_packs WHERE label = ANY($1::text[])`,
          [pl.map((p) => p.label)],
        )
      ).rows.map((r) => [r.label, r.id]),
    );

    const substances = [...new Set(saltName.values())];
    await db.query(
      `INSERT INTO medicine_catalogue_substances (name) SELECT unnest($1::text[]) ON CONFLICT (name) DO NOTHING`,
      [substances],
    );
    const substanceId = new Map<string, number>(
      (
        await db.query<{ id: number; name: string }>(
          `SELECT id, name FROM medicine_catalogue_substances WHERE name = ANY($1::text[])`,
          [substances],
        )
      ).rows.map((r) => [r.name, r.id]),
    );

    const compositions = new Map<string, Clean>();
    for (const c of out) if (c.salts.length) compositions.set(compositionText(c), c);
    const ct = [...compositions.keys()];
    await db.query(
      `INSERT INTO medicine_catalogue_compositions (text, incomplete)
       SELECT * FROM unnest($1::text[], $2::boolean[])
       ON CONFLICT (text) DO UPDATE SET incomplete = EXCLUDED.incomplete
       WHERE medicine_catalogue_compositions.incomplete IS DISTINCT FROM EXCLUDED.incomplete`,
      [ct, ct.map((t) => compositions.get(t)!.incomplete)],
    );
    const compositionId = new Map<string, number>(
      (
        await db.query<{ id: number; text: string }>(
          `SELECT id, text FROM medicine_catalogue_compositions WHERE text = ANY($1::text[])`,
          [ct],
        )
      ).rows.map((r) => [r.text, r.id]),
    );
    const links: [number, number, number, string | null][] = [];
    for (const [text, c] of compositions) {
      c.salts.forEach((s, i) =>
        links.push([
          compositionId.get(text)!,
          i,
          substanceId.get(saltName.get(s.key) ?? s.key)!,
          s.strength,
        ]),
      );
    }
    await db.query(
      `INSERT INTO medicine_catalogue_composition_substances (composition_id, position, substance_id, strength)
       SELECT * FROM unnest($1::int[], $2::smallint[], $3::int[], $4::text[])
       ON CONFLICT (composition_id, position)
       DO UPDATE SET substance_id = EXCLUDED.substance_id, strength = EXCLUDED.strength
       WHERE (medicine_catalogue_composition_substances.substance_id, medicine_catalogue_composition_substances.strength)
         IS DISTINCT FROM (EXCLUDED.substance_id, EXCLUDED.strength)`,
      [
        links.map((l) => l[0]),
        links.map((l) => l[1]),
        links.map((l) => l[2]),
        links.map((l) => l[3]),
      ],
    );

    const BATCH = 5000;
    for (let i = 0; i < out.length; i += BATCH) {
      const b = out.slice(i, i + BATCH);
      await db.query(
        `INSERT INTO medicine_catalogue
           (source, source_id, name, company_id, composition_id, pack_id, form, dosage_form, pack_quantity,
            topical, discontinued)
         SELECT $1, * FROM unnest($2::text[], $3::text[], $4::int[], $5::int[], $6::int[], $7::text[],
                                  $8::text[], $9::int[], $10::boolean[], $11::boolean[])
         ON CONFLICT (source, source_id) DO UPDATE SET
           name = EXCLUDED.name, company_id = EXCLUDED.company_id, composition_id = EXCLUDED.composition_id,
           pack_id = EXCLUDED.pack_id, form = EXCLUDED.form, dosage_form = EXCLUDED.dosage_form,
           pack_quantity = EXCLUDED.pack_quantity, topical = EXCLUDED.topical,
           discontinued = EXCLUDED.discontinued, imported_at = now()
         -- unchanged rows are left alone, so a re-run does not rewrite (and bloat) the whole table
         WHERE (medicine_catalogue.name, medicine_catalogue.company_id, medicine_catalogue.composition_id,
                medicine_catalogue.pack_id, medicine_catalogue.form, medicine_catalogue.dosage_form,
                medicine_catalogue.pack_quantity, medicine_catalogue.topical, medicine_catalogue.discontinued)
           IS DISTINCT FROM
               (EXCLUDED.name, EXCLUDED.company_id, EXCLUDED.composition_id, EXCLUDED.pack_id, EXCLUDED.form,
                EXCLUDED.dosage_form, EXCLUDED.pack_quantity, EXCLUDED.topical, EXCLUDED.discontinued)`,
        [
          source,
          b.map((c) => c.sourceId),
          b.map((c) => c.name),
          b.map((c) => (c.companyKey ? companyId.get(companyName.get(c.companyKey)!)! : null)),
          b.map((c) => (c.salts.length ? compositionId.get(compositionText(c))! : null)),
          b.map((c) => (c.pack ? packId.get(c.pack.label)! : null)),
          b.map((c) => c.form),
          b.map((c) => c.dosageForm),
          b.map((c) => c.packQuantity),
          b.map((c) => c.topical),
          b.map((c) => c.discontinued),
        ],
      );
      process.stdout.write(`\r  medicines ${Math.min(i + BATCH, out.length)} / ${out.length}`);
    }
    process.stdout.write('\n');
    const changed = await db.query(
      `SELECT count(*)::int AS n FROM medicine_catalogue WHERE source = $1 AND imported_at >= now()`,
      [source],
    );
    const removed = await db.query(
      `DELETE FROM medicine_catalogue WHERE source = $1 AND source_id <> ALL($2::text[])`,
      [source, out.map((c) => c.sourceId)],
    );
    await db.query('COMMIT');
    console.log(
      `Done. ${out.length} medicines in the catalogue: ${changed.rows[0]?.n ?? 0} new or changed, ${removed.rowCount ?? 0} removed.`,
    );
  } catch (e) {
    await db.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    await db.end();
  }
}

async function main() {
  const file = arg('file');
  if (!file || !fs.existsSync(file)) {
    console.error(
      'Usage: catalogue:import -- --file data.csv [--dry-run | --confirm] [--report out.json]',
    );
    process.exit(2);
  }
  const started = Date.now();
  const data = clean(file);
  const { report } = data;
  const summary = {
    ...report,
    packsUnparsed: report.packsUnparsed.slice(0, 50),
    namesOver150: report.namesOver150.slice(0, 20),
  };
  console.log(JSON.stringify(summary, null, 2));
  const out = arg('report');
  if (out) fs.writeFileSync(out, JSON.stringify(report, null, 2));
  console.log(`Cleaned in ${((Date.now() - started) / 1000).toFixed(1)} s.`);
  if (flag('dry-run')) return;
  if (!flag('confirm')) {
    console.error(
      'Nothing written. Add --confirm to write. Production: only after the legal review in ADR-002.',
    );
    process.exit(2);
  }
  await write(data, arg('source') ?? 'imd');
}

if (require.main === module) {
  main().catch((err: unknown) => {
    console.error(`catalogue:import failed: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
