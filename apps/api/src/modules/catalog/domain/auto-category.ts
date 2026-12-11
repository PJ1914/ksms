/**
 * Pure product auto-categorizer, one rule set per shop type (kirana and general store, medical, agri, food).
 *
 * Matches a product's name (and optional local name) against:
 * 1. The built-in category rules of the shop's type (brand + product keywords), then
 * 2. The shop's own existing category names (so custom categories work automatically).
 *
 * The built-in medical and agri category names are the starter categories those shops are created with.
 * Returns null if no rule matches so unrecognized items stay uncategorized rather than misclassified.
 */

export interface ExistingCategory {
  id: string;
  name: string;
}

export interface CategorySuggestion {
  /** Present when matched directly to one of the shop's existing categories. */
  categoryId?: string;
  categoryName: string;
}

interface CategoryRule {
  category: string;
  keywords: readonly string[];
  exclude?: readonly string[];
}

const KIRANA_RULES: readonly CategoryRule[] = [
  {
    category: 'Bath Soaps',
    keywords: [
      'bath soap',
      'soap',
      'santoor',
      'lux',
      'lifebuoy',
      'dettol',
      'cinthol',
      'pears',
      'medimix',
      'mysore sandal',
      'hamam',
      'rexona',
      'fiama',
      'liril',
      'body wash',
      'handwash',
      'hand wash',
      'dove soap',
      'dove bar',
    ],
    exclude: ['washing soap', 'detergent', 'dishwash', 'dish wash'],
  },
  {
    category: 'Detergents & Surf',
    keywords: [
      'surf',
      'rin',
      'tide',
      'ariel',
      'wheel',
      'ghadi',
      'nirma',
      'henko',
      'detergent',
      'washing powder',
      'washing soap',
      'washing bar',
      'vim',
      'pril',
      'exo',
      'dishwash',
      'dish wash',
      'harpic',
      'lizol',
      'comfort',
      'ujala',
      'fabric softener',
      'bleach',
      'phenyl',
      'floor cleaner',
      'toilet cleaner',
    ],
  },
  {
    category: 'Soups & Noodles',
    keywords: [
      'soup',
      'knorr',
      'ching',
      'maggi',
      'yippee',
      'noodles',
      'noodle',
      'pasta',
      'macaroni',
      'vermicelli',
      'semiya',
      'top ramen',
      'hakka',
    ],
  },
  {
    category: 'Personal Care',
    keywords: [
      'shampoo',
      'conditioner',
      'toothpaste',
      'tooth paste',
      'toothbrush',
      'colgate',
      'pepsodent',
      'close up',
      'closeup',
      'sensodyne',
      'dabur red',
      'clinic plus',
      'head & shoulders',
      'pantene',
      'sunsilk',
      'hair oil',
      'parachute',
      'navratna',
      'talc',
      'ponds',
      'vaseline',
      'lotion',
      'face wash',
      'facewash',
      'cream',
      'deodorant',
      'perfume',
      'fogg',
      'razor',
      'blade',
      'gillette',
      'sanitary',
      'whisper',
      'stayfree',
      'diaper',
      'pampers',
      'huggies',
    ],
    exclude: ['ice cream', 'fresh cream', 'biscuit'],
  },
  {
    category: 'Oils & Ghee',
    keywords: [
      'sunflower oil',
      'groundnut oil',
      'mustard oil',
      'coconut oil',
      'palm oil',
      'cooking oil',
      'refined oil',
      'rice bran',
      'oil',
      'ghee',
      'vanaspati',
      'dalda',
      'fortune',
      'freedom',
      'gold drop',
      'saffola',
      'dhara',
    ],
    exclude: ['hair oil', 'baby oil', 'massage oil', 'lamp oil'],
  },
  {
    category: 'Rice & Grains',
    keywords: [
      'rice',
      'sona masoori',
      'basmati',
      'kolam',
      'poha',
      'rava',
      'suji',
      'sooji',
      'atta',
      'maida',
      'besan',
      'wheat',
      'flour',
      'jowar',
      'bajra',
      'ragi',
      'millet',
      'oats',
      'dalia',
      'sago',
      'sabudana',
    ],
  },
  {
    category: 'Dal & Pulses',
    keywords: [
      'dal',
      'daal',
      'toor',
      'tuvar',
      'moong',
      'masoor',
      'urad',
      'chana',
      'rajma',
      'kabuli',
      'chole',
      'lentil',
      'pulses',
      'groundnut',
      'peanut',
      'soya',
      'beans',
    ],
  },
  {
    category: 'Spices & Masala',
    keywords: [
      'masala',
      'salt',
      'sugar',
      'jaggery',
      'bellam',
      'turmeric',
      'haldi',
      'chilli',
      'mirchi',
      'jeera',
      'cumin',
      'coriander',
      'dhaniya',
      'pepper',
      'cardamom',
      'elaichi',
      'clove',
      'cinnamon',
      'hing',
      'asafoetida',
      'tamarind',
      'pickle',
      'achar',
      'everest',
      'mdh',
      'mtr',
      'aachi',
      'catch',
      'ketchup',
      'sauce',
      'vinegar',
    ],
  },
  {
    category: 'Snacks & Biscuits',
    keywords: [
      'biscuit',
      'cookies',
      'cookie',
      'parle',
      'britannia',
      'good day',
      'marie',
      'bourbon',
      'oreo',
      'hide & seek',
      'krackjack',
      'monaco',
      'tiger',
      'chips',
      'lays',
      'kurkure',
      'bingo',
      'haldiram',
      'namkeen',
      'mixture',
      'bhujia',
      'chocolate',
      'dairy milk',
      'kitkat',
      '5 star',
      'munch',
      'perk',
      'candy',
      'toffee',
      'cake',
      'rusk',
      'bread',
      'bun',
      'popcorn',
    ],
  },
  {
    category: 'Beverages',
    keywords: [
      'tea',
      'chai',
      'coffee',
      'bru',
      'nescafe',
      'red label',
      'taj mahal',
      '3 roses',
      'boost',
      'horlicks',
      'bournvita',
      'complan',
      'juice',
      'maaza',
      'frooti',
      'slice',
      'coke',
      'coca cola',
      'pepsi',
      'sprite',
      'thums up',
      'limca',
      'mirinda',
      'fanta',
      '7up',
      'soda',
      'water',
      'bisleri',
      'kinley',
      'sting',
      'red bull',
      'sharbat',
      'rooh afza',
    ],
  },
  {
    category: 'Dairy',
    keywords: [
      'milk',
      'curd',
      'dahi',
      'paneer',
      'cheese',
      'butter',
      'buttermilk',
      'lassi',
      'amul',
      'heritage',
      'vijaya',
      'nandini',
      'aavin',
      'dodla',
      'jersey',
      'ice cream',
      'fresh cream',
      'condensed milk',
    ],
    exclude: ['dairy milk'],
  },
  {
    category: 'Household',
    keywords: [
      'agarbatti',
      'incense',
      'dhoop',
      'camphor',
      'kapoor',
      'matchbox',
      'matches',
      'candle',
      'mosquito',
      'good knight',
      'all out',
      'mortein',
      'hit',
      'odonil',
      'broom',
      'mop',
      'scrubber',
      'scotch brite',
      'foil',
      'tissue',
      'napkin',
      'battery',
      'duracell',
      'eveready',
      'bulb',
      'led',
    ],
  },
];

/** Medical shop: names are the starter categories of a new medical shop. */
const MEDICAL_RULES: readonly CategoryRule[] = [
  {
    category: 'Injections',
    keywords: ['injection', 'inj', 'insulin', 'vial', 'ampoule', 'syringe pen', 'vaccine'],
  },
  {
    category: 'Syrups',
    keywords: ['syrup', 'suspension', 'linctus', 'cough', 'expectorant', 'oral solution'],
  },
  {
    category: 'Ointments',
    keywords: ['ointment', 'cream', 'gel', 'lotion', 'spray', 'balm', 'volini', 'moov'],
    exclude: ['baby'],
  },
  {
    category: 'Baby Care',
    keywords: ['baby', 'diaper', 'infant', 'cerelac', 'lactogen', 'nan pro', 'johnson'],
  },
  {
    category: 'Devices',
    keywords: [
      'glucometer',
      'thermometer',
      'bp monitor',
      'nebulizer',
      'oximeter',
      'test strip',
      'weighing',
      'steamer',
    ],
  },
  {
    category: 'Surgicals',
    keywords: [
      'bandage',
      'gauze',
      'cotton',
      'gloves',
      'mask',
      'plaster',
      'dressing',
      'catheter',
      'cannula',
      'syringe',
      'needle',
      'crepe',
    ],
  },
  {
    category: 'OTC & Wellness',
    keywords: [
      'ors',
      'electral',
      'vitamin',
      'multivitamin',
      'protein',
      'zinc',
      'calcium',
      'glucon',
      'sanitizer',
      'dettol',
      'savlon',
      'hajmola',
      'digene',
      'eno',
      'honey',
      'chyawanprash',
      'tonic',
    ],
  },
  {
    category: 'Tablets & Capsules',
    keywords: [
      'tablet',
      'tab',
      'capsule',
      'cap',
      'strip',
      'dolo',
      'crocin',
      'paracetamol',
      'azithromycin',
      'amoxicillin',
      'cetirizine',
      'pantoprazole',
      'omeprazole',
      'metformin',
      'telmisartan',
      'amlodipine',
      'atorvastatin',
    ],
  },
];

/** Agri shop: names are the starter categories of a new agri shop. */
const AGRI_RULES: readonly CategoryRule[] = [
  {
    category: 'Bio Fertilizers',
    keywords: [
      'bio fertilizer',
      'biofertilizer',
      'azotobacter',
      'rhizobium',
      'azospirillum',
      'psb',
      'mycorrhiza',
      'trichoderma',
      'vermicompost',
      'compost',
    ],
  },
  {
    category: 'Bio Pesticides',
    keywords: ['neem', 'azadirachtin', 'bt ', 'beauveria', 'bio pesticide', 'verticillium'],
  },
  {
    category: 'Micronutrients',
    keywords: [
      'micronutrient',
      'zinc sulphate',
      'zinc sulfate',
      'boron',
      'chelated',
      'multimicro',
      'ferrous sulphate',
      'magnesium sulphate',
      'sulphur',
    ],
  },
  {
    category: 'Chemical Fertilizers',
    keywords: [
      'urea',
      'dap',
      'mop',
      'potash',
      'npk',
      'ssp',
      'super phosphate',
      'ammonium',
      'complex',
      '10 26 26',
      '20 20 0 13',
      '19 19 19',
      '17 17 17',
      '28 28 0',
      'fertilizer',
    ],
  },
  {
    category: 'Insecticides',
    keywords: [
      'insecticide',
      'imidacloprid',
      'chlorpyrifos',
      'cypermethrin',
      'acephate',
      'thiamethoxam',
      'emamectin',
      'fipronil',
      'monocrotophos',
      'lambda',
      'profenofos',
    ],
  },
  {
    category: 'Fungicides',
    keywords: [
      'fungicide',
      'mancozeb',
      'carbendazim',
      'copper oxychloride',
      'hexaconazole',
      'azoxystrobin',
      'propiconazole',
      'metalaxyl',
      'tricyclazole',
    ],
  },
  {
    category: 'Herbicides',
    keywords: [
      'herbicide',
      'glyphosate',
      'paraquat',
      '2 4 d',
      'butachlor',
      'pendimethalin',
      'atrazine',
      'weedicide',
    ],
  },
  {
    category: 'Seeds',
    keywords: [
      'seed',
      'seeds',
      'hybrid',
      'paddy',
      'cotton seed',
      'maize',
      'chilli seed',
      'bt cotton',
    ],
  },
  {
    category: 'Farm Tools & Sprayers',
    keywords: [
      'sprayer',
      'knapsack',
      'nozzle',
      'secateur',
      'sickle',
      'spade',
      'hose',
      'drip',
      'tarpaulin',
      'mulch',
      'gloves',
      'mask',
    ],
  },
];

/**
 * Food counter, restaurant or cafe: dishes and drinks by the groups most menus use. The shop's own groups still
 * win (step 2). Raw ingredients (oil, rice, dal, spices, milk) fall through to the kirana rules.
 */
const FOOD_RULES: readonly CategoryRule[] = [
  {
    category: 'Beverages',
    keywords: [
      'tea',
      'chai',
      'coffee',
      'juice',
      'lassi',
      'shake',
      'milkshake',
      'soda',
      'lime',
      'buttermilk',
      'cold drink',
      'mojito',
      'smoothie',
    ],
    exclude: ['powder', 'leaves', 'packet'],
  },
  {
    category: 'Desserts',
    keywords: [
      'ice cream',
      'icecream',
      'gulab jamun',
      'halwa',
      'kulfi',
      'falooda',
      'brownie',
      'cake',
      'sweet',
    ],
    exclude: ['sweet puri'],
  },
  {
    category: 'Biryani & Rice',
    keywords: ['biryani', 'pulao', 'fried rice', 'rice bowl', 'khichdi'],
  },
  {
    category: 'Breads & Rotis',
    keywords: ['roti', 'naan', 'paratha', 'kulcha', 'chapati', 'dosa'],
  },
  {
    category: 'Starters',
    keywords: [
      'starter',
      'tikka',
      'manchurian',
      'kebab',
      'pakoda',
      'pakora',
      '65',
      'fries',
      'nuggets',
    ],
  },
  { category: 'Chaat', keywords: ['chaat', 'puri', 'bhel', 'tikki', 'papdi', 'dahi papad'] },
  { category: 'Pav', keywords: ['pav', 'bhaji', 'vada pav', 'wada pav', 'sandwich', 'burger'] },
  { category: 'Meals', keywords: ['meal', 'thali', 'combo', 'curry', 'dal fry', 'paneer'] },
];

/** The built-in rules for a shop type, in the order they are tried. */
function rulesFor(businessType?: string | null): readonly CategoryRule[] {
  switch (businessType) {
    case 'MEDICAL':
      return MEDICAL_RULES;
    case 'AGRI':
      return AGRI_RULES;
    case 'FOOD':
      return [...FOOD_RULES, ...KIRANA_RULES];
    default:
      return KIRANA_RULES;
  }
}

function normalize(text: string): string {
  return ` ${text
    .toLowerCase()
    .replace(/[^a-z0-9&]+/g, ' ')
    .trim()} `;
}

function hasPhrase(haystack: string, phrase: string): boolean {
  const clean = phrase.toLowerCase().trim();
  if (!clean) return false;
  return haystack.includes(` ${clean} `) || haystack.includes(` ${clean}s `);
}

export function inferCategory(
  name: string,
  localName?: string | null,
  existingCategories: readonly ExistingCategory[] = [],
  businessType?: string | null,
): CategorySuggestion | null {
  const haystack = normalize(`${name} ${localName ?? ''}`);

  // 1. Check built-in rules first (they have exact exclusions like "hair oil" vs "oil" and "dairy milk" vs "milk").
  for (const rule of rulesFor(businessType)) {
    if (rule.exclude?.some((ex) => hasPhrase(haystack, ex))) continue;
    if (rule.keywords.some((kw) => hasPhrase(haystack, kw))) {
      const existing = existingCategories.find(
        (c) => c.name.toLowerCase() === rule.category.toLowerCase(),
      );
      return { categoryId: existing?.id, categoryName: existing?.name ?? rule.category };
    }
  }

  // 2. Fallback: match against any custom shop category name (e.g. "Stationery" -> "Nataraj Stationery Set").
  for (const cat of existingCategories) {
    const cleanName = cat.name.trim().toLowerCase();
    if (cleanName.length < 3) continue;
    const singular =
      cleanName.endsWith('s') && cleanName.length > 4 ? cleanName.slice(0, -1) : cleanName;
    if (hasPhrase(haystack, cleanName) || hasPhrase(haystack, singular)) {
      return { categoryId: cat.id, categoryName: cat.name };
    }
  }

  return null;
}
