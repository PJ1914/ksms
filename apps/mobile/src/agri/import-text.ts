/** Turns a pasted product list (copied from Excel/Sheets, or CSV) into rows for POST /agri/products/import. */

export interface AgriImportRow {
  name: string;
  kind: string;
  baseUnit: string;
  packUnit?: string;
  packQuantity?: string;
  composition?: string;
  manufacturer?: string;
  crop?: string;
  variety?: string;
  cropsUsedFor?: string[];
  isSubsidised?: boolean;
  gstRatePercent?: string;
  hsnCode?: string;
}

export interface AgriImportParse {
  rows: AgriImportRow[];
  problems: { line: number; message: string }[];
}

export const IMPORT_COLUMNS = [
  'name',
  'kind',
  'unit',
  'pack',
  'packqty',
  'composition',
  'manufacturer',
  'crop',
  'variety',
  'crops',
  'subsidised',
  'gst',
  'hsn',
] as const;
type Column = (typeof IMPORT_COLUMNS)[number];

const KINDS = [
  'FERTILIZER',
  'MICRONUTRIENT',
  'BIO_FERTILIZER',
  'PESTICIDE',
  'BIO_PESTICIDE',
  'SEED',
  'TOOL',
  'OTHER',
];
const BASE_UNITS = ['KG', 'G', 'L', 'ML', 'PCS', 'PACKET'];
const PACK_UNITS = [
  'BAG',
  'SACK',
  'BOTTLE',
  'PACKET',
  'POUCH',
  'DRUM',
  'CAN',
  'BOX',
  'TIN',
  'CARTON',
];

/** Splits one line on tabs when it has them, else on commas (quotes keep a comma inside a cell). */
function cells(line: string): string[] {
  if (line.includes('\t')) return line.split('\t').map((c) => c.trim());
  const out: string[] = [];
  let cell = '';
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === ',' && !quoted) {
      out.push(cell.trim());
      cell = '';
    } else cell += ch;
  }
  out.push(cell.trim());
  return out;
}

export function parseAgriList(text: string): AgriImportParse {
  const lines = text.split(/\r?\n/);
  const rows: AgriImportRow[] = [];
  const problems: AgriImportParse['problems'] = [];
  let order: (Column | null)[] = [...IMPORT_COLUMNS];
  let first = true;
  lines.forEach((raw, i) => {
    if (!raw.trim()) return;
    const parts = cells(raw);
    if (first) {
      first = false;
      const header = parts.map((p) => p.toLowerCase().replace(/[^a-z]/g, ''));
      if (header.includes('name') && header.includes('kind')) {
        order = header.map((h) =>
          (IMPORT_COLUMNS as readonly string[]).includes(h) ? (h as Column) : null,
        );
        return;
      }
    }
    const get = (c: Column) => parts[order.indexOf(c)]?.trim() ?? '';
    const fail = (message: string) => problems.push({ line: i + 1, message });
    const name = get('name');
    if (name.length < 2) return fail('Name is missing');
    const kind = get('kind')
      .toUpperCase()
      .replace(/[\s-]+/g, '_');
    if (!KINDS.includes(kind)) return fail(`Kind must be one of ${KINDS.join(', ')}`);
    const unit = get('unit').toUpperCase() || 'KG';
    if (!BASE_UNITS.includes(unit)) return fail(`Unit must be one of ${BASE_UNITS.join(', ')}`);
    const pack = get('pack').toUpperCase();
    const packqty = get('packqty');
    if (pack && !PACK_UNITS.includes(pack))
      return fail(`Pack must be one of ${PACK_UNITS.join(', ')}`);
    if (pack && !(Number(packqty) > 0)) return fail('Pack needs packqty (how much one pack holds)');
    const crop = get('crop');
    if (kind === 'SEED' && !crop) return fail('A seed needs its crop');
    const subsidised = /^(y|yes|true|1)$/i.test(get('subsidised'));
    if (subsidised && kind !== 'FERTILIZER') return fail('Only a fertilizer can be subsidised');
    const crops = get('crops')
      .split(';')
      .map((c) => c.trim())
      .filter(Boolean);
    rows.push({
      name,
      kind,
      baseUnit: unit,
      ...(pack ? { packUnit: pack, packQuantity: packqty } : {}),
      ...(get('composition') ? { composition: get('composition') } : {}),
      ...(get('manufacturer') ? { manufacturer: get('manufacturer') } : {}),
      ...(kind === 'SEED' ? { crop, ...(get('variety') ? { variety: get('variety') } : {}) } : {}),
      ...(crops.length ? { cropsUsedFor: crops } : {}),
      ...(subsidised ? { isSubsidised: true } : {}),
      ...(get('gst') ? { gstRatePercent: get('gst').replace('%', '') } : {}),
      ...(get('hsn') ? { hsnCode: get('hsn') } : {}),
    });
  });
  return { rows, problems };
}

/** A starter list of common items. No brand names; the owner adds their own brands. Check GST rates before use. */
export const SAMPLE_LIST = [
  IMPORT_COLUMNS.join(','),
  'Urea 45 kg,FERTILIZER,KG,BAG,45,Urea 46% N,,,,Paddy;Maize;Cotton,yes,5,',
  'DAP 50 kg,FERTILIZER,KG,BAG,50,DAP 18:46:0,,,,Paddy;Cotton,yes,5,',
  'MOP 50 kg,FERTILIZER,KG,BAG,50,Potash 60% K2O,,,,Paddy;Chilli,yes,5,',
  'SSP 50 kg,FERTILIZER,KG,BAG,50,SSP 16% P2O5,,,,Groundnut,yes,5,',
  'NPK 10:26:26 50 kg,FERTILIZER,KG,BAG,50,NPK 10:26:26,,,,Cotton;Chilli,yes,5,',
  'NPK 20:20:0:13 50 kg,FERTILIZER,KG,BAG,50,NPK 20:20:0:13,,,,Paddy;Maize,yes,5,',
  'NPK 12:32:16 50 kg,FERTILIZER,KG,BAG,50,NPK 12:32:16,,,,Paddy,yes,5,',
  'NPK 14:35:14 50 kg,FERTILIZER,KG,BAG,50,NPK 14:35:14,,,,Cotton,yes,5,',
  'NPK 19:19:19 1 kg,FERTILIZER,KG,PACKET,1,NPK 19:19:19 water soluble,,,,Chilli;Vegetables,,5,',
  'Ammonium sulphate 50 kg,FERTILIZER,KG,BAG,50,Ammonium sulphate 20.6% N,,,,Paddy,,5,',
  'Calcium nitrate 25 kg,FERTILIZER,KG,BAG,25,Calcium nitrate,,,,Tomato,,5,',
  'Potassium nitrate 1 kg,FERTILIZER,KG,PACKET,1,Potassium nitrate 13:0:45,,,,Cotton,,5,',
  'Zinc sulphate 10 kg,MICRONUTRIENT,KG,BAG,10,Zinc sulphate 21% Zn,,,,Paddy,,5,',
  'Ferrous sulphate 1 kg,MICRONUTRIENT,KG,PACKET,1,Ferrous sulphate 19% Fe,,,,Paddy,,5,',
  'Boron 1 kg,MICRONUTRIENT,KG,PACKET,1,Boron 20%,,,,Cotton,,5,',
  'Magnesium sulphate 25 kg,MICRONUTRIENT,KG,BAG,25,Magnesium sulphate,,,,Cotton,,5,',
  'Azospirillum 1 kg,BIO_FERTILIZER,KG,PACKET,1,Azospirillum,,,,Paddy,,5,',
  'PSB 1 kg,BIO_FERTILIZER,KG,PACKET,1,Phosphate solubilising bacteria,,,,Paddy,,5,',
  'Rhizobium 200 g,BIO_FERTILIZER,G,PACKET,200,Rhizobium,,,,Groundnut,,5,',
  'Chlorpyrifos 20% EC 1 L,PESTICIDE,ML,BOTTLE,1000,Chlorpyrifos 20% EC,,,,Paddy,,18,',
  'Imidacloprid 17.8% SL 250 ml,PESTICIDE,ML,BOTTLE,250,Imidacloprid 17.8% SL,,,,Cotton;Chilli,,18,',
  'Acephate 75% SP 500 g,PESTICIDE,G,PACKET,500,Acephate 75% SP,,,,Cotton,,18,',
  'Lambda cyhalothrin 5% EC 500 ml,PESTICIDE,ML,BOTTLE,500,Lambda cyhalothrin 5% EC,,,,Cotton,,18,',
  'Emamectin benzoate 5% SG 100 g,PESTICIDE,G,PACKET,100,Emamectin benzoate 5% SG,,,,Chilli,,18,',
  'Mancozeb 75% WP 500 g,PESTICIDE,G,PACKET,500,Mancozeb 75% WP,,,,Chilli;Tomato,,18,',
  'Carbendazim 50% WP 250 g,PESTICIDE,G,PACKET,250,Carbendazim 50% WP,,,,Paddy,,18,',
  'Hexaconazole 5% EC 1 L,PESTICIDE,ML,BOTTLE,1000,Hexaconazole 5% EC,,,,Paddy,,18,',
  'Copper oxychloride 50% WP 500 g,PESTICIDE,G,PACKET,500,Copper oxychloride 50% WP,,,,Chilli,,18,',
  'Glyphosate 41% SL 1 L,PESTICIDE,ML,BOTTLE,1000,Glyphosate 41% SL,,,,,,18,',
  'Pretilachlor 50% EC 500 ml,PESTICIDE,ML,BOTTLE,500,Pretilachlor 50% EC,,,,Paddy,,18,',
  '2 4-D amine salt 58% SL 1 L,PESTICIDE,ML,BOTTLE,1000,2 4-D amine salt 58% SL,,,,Maize,,18,',
  'Neem oil 1500 ppm 1 L,BIO_PESTICIDE,ML,BOTTLE,1000,Azadirachtin 1500 ppm,,,,Cotton,,5,',
  'Trichoderma viride 1 kg,BIO_PESTICIDE,KG,PACKET,1,Trichoderma viride,,,,Groundnut,,5,',
  'Paddy seed 25 kg,SEED,KG,BAG,25,,,Paddy,,,,,',
  'Cotton seed 450 g,SEED,G,PACKET,450,,,Cotton,,,,,',
  'Maize seed 5 kg,SEED,KG,BAG,5,,,Maize,,,,,',
  'Chilli seed 10 g,SEED,G,PACKET,10,,,Chilli,,,,,',
  'Groundnut seed 30 kg,SEED,KG,BAG,30,,,Groundnut,,,,,',
  'Tomato seed 10 g,SEED,G,PACKET,10,,,Tomato,,,,,',
  'Knapsack sprayer 16 L,TOOL,PCS,,,,,,,,,18,',
].join('\n');
