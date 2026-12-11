/**
 * Turns what the shopkeeper says on "New stock arrived" into form commands. Pure text rules: it runs on the
 * phone, on every partial result, so the boxes fill while the person is still talking.
 *
 * Only recognised phrases become commands. Words left over are offered as a product name, and the caller adds a
 * line only if the shop really has a product by that name, so other talk does nothing.
 */
export type VoiceField = 'quantity' | 'free' | 'cost' | 'mrp' | 'gst' | 'discount' | 'sell';

export type VoiceCommand =
  | { type: 'product'; text: string; asked: boolean }
  | { type: 'number'; field: VoiceField; value: string; unit?: string }
  | { type: 'batch'; value: string }
  | { type: 'month'; field: 'expiry' | 'mfd'; value: string }
  /** "no, thirty five": replaces whatever was filled last. */
  | { type: 'correct'; value: string };

const ONES: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  // Hindi and Telugu, as the phone spells them in Latin letters
  ek: 1,
  okati: 1,
  okka: 1,
  rendu: 2,
  teen: 3,
  moodu: 3,
  char: 4,
  chaar: 4,
  nalugu: 4,
  paanch: 5,
  panch: 5,
  aidu: 5,
  chhe: 6,
  chhah: 6,
  aaru: 6,
  saat: 7,
  edu: 7,
  aath: 8,
  enimidi: 8,
  nau: 9,
  tommidi: 9,
  das: 10,
  padi: 10,
  gyarah: 11,
  barah: 12,
  terah: 13,
  chaudah: 14,
  pandrah: 15,
  solah: 16,
  satrah: 17,
  atharah: 18,
  unnis: 19,
  pachees: 25,
  paintees: 35,
  paintalis: 45,
  pachhattar: 75,
};
const TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  bees: 20,
  iravai: 20,
  tees: 30,
  muppai: 30,
  chalis: 40,
  nalabhai: 40,
  pachas: 50,
  yabhai: 50,
  saath: 60,
  aravai: 60,
  sattar: 70,
  debbhai: 70,
  assi: 80,
  enabhai: 80,
  nabbe: 90,
  tombhai: 90,
};
const SCALES: Record<string, number> = {
  hundred: 100,
  sau: 100,
  vanda: 100,
  noru: 100,
  thousand: 1000,
  hazaar: 1000,
  hazar: 1000,
  veyyi: 1000,
  lakh: 100000,
};
const HUNDREDS = new Set(['hundred', 'sau', 'vanda', 'noru']);

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];

/** Spoken unit word → unit code. */
const UNITS: Record<string, string> = {
  strip: 'STRIP',
  strips: 'STRIP',
  tablet: 'TAB',
  tablets: 'TAB',
  capsule: 'CAP',
  capsules: 'CAP',
  bottle: 'BOTTLE',
  bottles: 'BOTTLE',
  box: 'BOX',
  boxes: 'BOX',
  bag: 'BAG',
  bags: 'BAG',
  packet: 'PACKET',
  packets: 'PACKET',
  pack: 'PACKET',
  packs: 'PACKET',
  tube: 'TUBE',
  tubes: 'TUBE',
  vial: 'VIAL',
  vials: 'VIAL',
  piece: 'PCS',
  pieces: 'PCS',
  carton: 'CARTON',
  cartons: 'CARTON',
  drum: 'DRUM',
  drums: 'DRUM',
  kg: 'KG',
  kilo: 'KG',
  kilos: 'KG',
  litre: 'L',
  litres: 'L',
  liter: 'L',
  liters: 'L',
  patta: 'STRIP',
  pattas: 'STRIP',
  patti: 'STRIP',
  dabba: 'BOX',
  dabbe: 'BOX',
  botal: 'BOTTLE',
};

const FIELD_WORDS: Record<string, VoiceField> = {
  quantity: 'quantity',
  qty: 'quantity',
  free: 'free',
  cost: 'cost',
  rate: 'cost',
  mrp: 'mrp',
  gst: 'gst',
  discount: 'discount',
  sell: 'sell',
  price: 'sell',
  daam: 'sell',
  dhara: 'cost',
};

/** Words that carry no meaning between a field name and its value, or around a product name. */
const FILLER = new Set([
  'is',
  'of',
  'rupees',
  'rupee',
  'rupaye',
  'rupayalu',
  'rs',
  'percent',
  'the',
  'and',
  'number',
  'no',
  'at',
  'to',
  'date',
  'per',
  'uh',
  'um',
  'okay',
  'ok',
]);

function normalise(text: string): string[] {
  return (
    text
      .toLowerCase()
      .replace(/₹/g, ' rupees ')
      // "M.R.P." and "m r p" are one word; so is "g s t"
      .replace(/\bm\.?\s?r\.?\s?p\b\.?/g, ' mrp ')
      .replace(/\bg\.?\s?s\.?\s?t\b\.?/g, ' gst ')
      .replace(/\b(buying|cost|purchase) (price|rate)\b/g, ' cost ')
      .replace(/\b(selling|sale) (price|rate)\b/g, ' sell ')
      .replace(/(\d),(?=\d{3}\b)/g, '$1')
      .replace(/%/g, ' percent ')
      .replace(/-/g, ' ')
      .replace(/[,!?;]/g, ' ')
      .replace(/\.(?!\d)/g, ' ')
      .split(/\s+/)
      .filter(Boolean)
  );
}

const isDigits = (w: string) => /^\d+(\.\d+)?$/.test(w);
const isNumberWord = (w: string) => w in ONES || w in TENS || w in SCALES;

/** Reads a number starting at `i`, in digits or words. Returns the value and how many words it used. */
export function readNumber(words: string[], i: number): { value: string; used: number } | null {
  const first = words[i];
  if (first === undefined) return null;
  if (isDigits(first)) return { value: first, used: 1 };
  if (!isNumberWord(first)) return null;
  let total = 0;
  let group = 0;
  let j = i;
  while (j < words.length) {
    const w = words[j]!;
    if (w in ONES) {
      if (group % 10 !== 0 || (group % 100 !== 0 && ONES[w]! > 9)) break;
      group += ONES[w]!;
    } else if (w in TENS) {
      if (group % 100 !== 0) break;
      group += TENS[w]!;
    } else if (HUNDREDS.has(w)) {
      group = (group || 1) * 100;
    } else if (w in SCALES) {
      total += (group || 1) * SCALES[w]!;
      group = 0;
    } else if (w === 'and' && j > i && isNumberWord(words[j + 1] ?? '')) {
      // "one hundred and twenty"
    } else break;
    j++;
  }
  let value = String(total + group);
  if (words[j] === 'point') {
    let decimals = '';
    let k = j + 1;
    while (k < words.length) {
      const w = words[k]!;
      if (/^\d+$/.test(w)) decimals += w;
      else if (w in ONES && ONES[w]! <= 9) decimals += String(ONES[w]);
      else break;
      k++;
    }
    if (decimals) {
      value += `.${decimals}`;
      j = k;
    }
  }
  return { value, used: j - i };
}

function skipFiller(words: string[], i: number): number {
  while (i < words.length && FILLER.has(words[i]!)) i++;
  return i;
}

/** "march 2027", "march 27", "3 2027", "03/2027" → "03/2027". */
function readMonth(words: string[], i: number): { value: string; used: number } | null {
  const start = skipFiller(words, i);
  const w = words[start];
  if (w === undefined) return null;
  const slashed = /^(\d{1,2})\/(\d{2}|\d{4})$/.exec(w);
  let month: number;
  let j = start + 1;
  let year: string;
  if (slashed) {
    month = Number(slashed[1]);
    year = slashed[2]!;
  } else {
    const named = MONTHS.findIndex((m) => w === m || (w.length >= 3 && m.slice(0, 3) === w));
    if (named >= 0) month = named + 1;
    else {
      const n = readNumber(words, start);
      if (!n) return null;
      month = Number(n.value);
      j = start + n.used;
    }
    const y = words[j] ?? '';
    if (/^(20)?\d{2}$/.test(y)) {
      year = y;
      j++;
    } else {
      // "two thousand twenty seven", "twenty twenty seven"
      const a = readNumber(words, j);
      if (!a) return null;
      if (a.value === '20') {
        const b = readNumber(words, j + a.used);
        if (!b) return null;
        year = String(2000 + Number(b.value));
        j += a.used + b.used;
      } else {
        year = a.value;
        j += a.used;
      }
    }
  }
  if (year.length === 2) year = `20${year}`;
  if (month < 1 || month > 12 || !/^20\d{2}$/.test(year)) return null;
  return { value: `${String(month).padStart(2, '0')}/${year}`, used: j - i };
}

/** Batch numbers are spelt out ("A B 1 2 3"): join single characters and digit groups. */
function readBatch(words: string[], i: number): { value: string; used: number } | null {
  let j = skipFiller(words, i);
  let out = '';
  while (j < words.length) {
    const w = words[j]!;
    if (w in FIELD_WORDS || ['expiry', 'expires', 'batch', 'next', 'add', 'made'].includes(w))
      break;
    const n = readNumber(words, j);
    if (n && UNITS[words[j + n.used] ?? '']) break;
    if (/\d/.test(w)) out += w;
    else if (w.length <= 2) out += w;
    else if (n) {
      out += n.value;
      j += n.used;
      continue;
    } else if (!out) out += w;
    else break;
    j++;
  }
  const value = out.toUpperCase().replace(/[^A-Z0-9/]/g, '');
  return value ? { value, used: j - i } : null;
}

export function parseSpeech(text: string): VoiceCommand[] {
  const words = normalise(text);
  const out: VoiceCommand[] = [];
  let name: string[] = [];
  let asked = false;
  const flush = () => {
    const cleaned = name.filter((w) => !FILLER.has(w));
    if (cleaned.some((w) => /[a-z]/.test(w))) {
      out.push({ type: 'product', text: cleaned.join(' '), asked });
    }
    name = [];
    asked = false;
  };

  let i = 0;
  // a correction: "no thirty five", "sorry 35", "change it to 35"
  if (
    ['no', 'nahi', 'nahin', 'kaadu', 'kadu', 'sorry', 'change', 'correction', 'wrong'].includes(
      words[0] ?? '',
    )
  ) {
    let j = 1;
    while (j < words.length && (FILLER.has(words[j]!) || words[j] === 'it')) j++;
    const n = readNumber(words, j);
    if (n && !UNITS[words[j + n.used] ?? '']) {
      out.push({ type: 'correct', value: n.value });
      i = j + n.used;
    }
  }

  while (i < words.length) {
    const w = words[i]!;

    if (w === 'next' || w === 'add') {
      flush();
      asked = true;
      i++;
      if (words[i] === 'item' || words[i] === 'medicine' || words[i] === 'product') i++;
      continue;
    }

    if (w === 'batch' || w === 'lot') {
      const b = readBatch(words, i + 1);
      if (b) {
        flush();
        out.push({ type: 'batch', value: b.value });
        i += 1 + b.used;
        continue;
      }
    }

    if (['expiry', 'expires', 'exp', 'made', 'mfg', 'manufactured'].includes(w)) {
      const m = readMonth(words, i + 1);
      if (m) {
        flush();
        const field = w.startsWith('exp') ? 'expiry' : 'mfd';
        out.push({ type: 'month', field, value: m.value });
        i += 1 + m.used;
        continue;
      }
    }

    const field = FIELD_WORDS[w];
    if (field) {
      const at = skipFiller(words, i + 1);
      const n = readNumber(words, at);
      if (n) {
        flush();
        let j = at + n.used;
        const unit = field === 'quantity' || field === 'free' ? UNITS[words[j] ?? ''] : undefined;
        if (unit) j++;
        out.push({ type: 'number', field, value: n.value, ...(unit ? { unit } : {}) });
        i = skipFiller(words, j);
        continue;
      }
    }

    // "ten strips", "two strips free"
    const n = readNumber(words, i);
    if (n) {
      const unit = UNITS[words[i + n.used] ?? ''];
      if (unit) {
        flush();
        let j = i + n.used + 1;
        const free = words[j] === 'free';
        if (free) j++;
        out.push({ type: 'number', field: free ? 'free' : 'quantity', value: n.value, unit });
        i = j;
        continue;
      }
      // part of a name: "Dolo six hundred fifty", "Azithral 500"
      name.push(isDigits(w) ? w : n.value);
      i += n.used;
      continue;
    }

    name.push(w);
    i++;
  }
  flush();
  return out;
}

/**
 * Which search results are really what was said. Every spoken word must be in the product's name, brand or salt,
 * so ordinary talk matches nothing. More than one result means the app must ask.
 */
export function matchProducts<T extends { name: string; extra?: string }>(
  spoken: string,
  hits: T[],
): T[] {
  const words = normalise(spoken).filter((w) => !FILLER.has(w));
  if (words.length === 0) return [];
  const has = (hay: string, w: string) =>
    isDigits(w)
      ? new RegExp(`(^|[^0-9.])${w.replace('.', '\\.')}($|[^0-9.])`).test(hay)
      : hay.includes(w);
  const found = hits.filter((h) => {
    const hay = `${h.name} ${h.extra ?? ''}`.toLowerCase();
    return words.every((w) => has(hay, w));
  });
  const exact = found.filter((h) => normalise(h.name).join(' ') === words.join(' '));
  return exact.length === 1 ? exact : found;
}
