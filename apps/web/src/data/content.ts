import type { BillingMonths } from '../utils/pricing';

export interface ServiceItem {
  id: string;
  badge: string;
  title: string;
  description: string;
  highlights: string[];
  art: string;
  tint: 'green' | 'mango' | 'blue' | 'tomato' | 'lavender';
}

export interface ShowcaseTab {
  id: string;
  label: string;
  headline: string;
  summary: string;
  metric: string;
  metricLabel: string;
  art: string;
  steps: { title: string; detail: string }[];
}

export interface PlanTier {
  code: string;
  name: string;
  tagline: string;
  monthlyPrice: string;
  popular?: boolean;
  /** Not sold through the app sign-up yet: the button opens the demo form for this plan instead. */
  contactOnly?: boolean;
  cta: string;
  durationDiscounts: Partial<Record<BillingMonths, string>>;
  limits: string;
  features: string[];
}

export interface FaqItem {
  question: string;
  answer: string;
}

export const SITE_CONFIG = {
  appUrl: import.meta.env.VITE_APP_URL || 'https://app.yapaaram.com',
  whatsappNumber: import.meta.env.VITE_WHATSAPP_NUMBER || '919876543210',
  supportEmail: import.meta.env.VITE_SUPPORT_EMAIL || 'support@yapaaram.com',
  /** Direct link to the Android app (APK). The download button is hidden until this is set. */
  apkUrl: import.meta.env.VITE_APK_URL || '',
};

export const DURATION_OPTIONS: { months: BillingMonths; label: string; badge?: string }[] = [
  { months: 1, label: 'Monthly' },
  { months: 3, label: '3 Months', badge: 'Save 5%' },
  { months: 6, label: '6 Months', badge: 'Save 10%' },
  { months: 12, label: 'Yearly', badge: 'Save 15%' },
];

export const TRUST_PILLARS = [
  {
    label: 'Bills Never Lost',
    detail: 'If the net drops, the bill is saved and finished when it returns',
  },
  {
    label: 'GST & Non-GST Ready',
    detail: 'CGST/SGST tax invoices & PDF bills you can share on WhatsApp',
  },
  { label: 'Loose & Packed Units', detail: 'Buy in Bags, sell in Kg, Grams, or Pieces' },
  {
    label: '1-Tap Lost Phone Block',
    detail: 'Sign out & block any staff phone from your own phone',
  },
];

export interface ShopKind {
  id: string;
  title: string;
  /** 'ready' = everything listed works in the app today; 'basics' = core features work, dedicated ones are being built. */
  status: 'ready' | 'dedicated' | 'basics';
  art: string;
  tint: ServiceItem['tint'];
  points: string[];
  /** Pre-selects this type in the demo form. */
  demoType: string;
}

/** Who Yapaaram is for. Keep every point true to what the app does today. */
export const SHOP_KINDS: ShopKind[] = [
  {
    id: 'kirana',
    title: 'Kirana & General Store',
    status: 'ready',
    art: '/assets/shopfront.png',
    tint: 'green',
    points: [
      'Quick-sell tiles for daily staples',
      'Buy by the bag, sell loose by kg or g',
      'Khata with part-cash, part-credit bills',
    ],
    demoType: 'Kirana & General Store',
  },
  {
    id: 'supermarket',
    title: 'Supermarket & Mini-Mart',
    status: 'ready',
    art: '/assets/basket.png',
    tint: 'mango',
    points: [
      'Barcode billing on phone or counter PC',
      'Several counters and branches in sync',
      'Cashiers bill; only owners see profit',
    ],
    demoType: 'Supermarket / Mini-Mart',
  },
  {
    id: 'medical',
    title: 'Medical Shop & Pharmacy',
    status: 'dedicated',
    art: '/assets/bill-saved.png',
    tint: 'blue',
    points: [
      'Batch, expiry & MRP; sell by strip or tablet',
      'Rx, Schedule H1 and X registers with PDF',
      'Drug licence and pharmacist on every bill',
    ],
    demoType: 'Medical / Pharmacy',
  },
  {
    id: 'wholesale',
    title: 'Wholesale, Distributors & Agencies',
    status: 'ready',
    art: '/assets/supplier-truck.png',
    tint: 'lavender',
    points: [
      'Cartons, boxes and bags with unit conversion',
      'Party credit limits and the buyer’s GSTIN on the bill',
      'Collection agents recover dues with receipts',
    ],
    demoType: 'Wholesale / Distributor / Agency',
  },
  {
    id: 'agri',
    title: 'Fertilizer, Seeds & Pesticides',
    status: 'ready',
    art: '/assets/khata.png',
    tint: 'tomato',
    points: [
      'Farmer bill with batch, expiry and your licence numbers',
      'Farmer khata till harvest, village by village, with reminders',
      'Fertilizer, seed and pesticide registers as PDF, and a PoS stock check',
    ],
    demoType: 'Fertilizer, Seeds & Pesticides Store',
  },
  {
    id: 'other',
    title: 'Any Other Retail Counter',
    status: 'ready',
    art: '/assets/reports.png',
    tint: 'green',
    points: [
      'Stationery, hardware, bakery, mobile and more',
      'Your own categories, units and prices',
      'Expenses, cashbook and daily closing',
    ],
    demoType: 'Other Retail Shop',
  },
];

export const SERVICES: ServiceItem[] = [
  {
    id: 'billing',
    badge: 'Counter Speed',
    title: '3-Tap Fast Billing & Barcode Scan',
    description:
      'Serve rush-hour queues without fumbling. Tap top-selling quick items, scan any barcode, or repeat a regular customer’s last bill in one tap.',
    highlights: [
      'Cash, UPI, Card, Khata & split payments',
      'Share GST or plain PDF bills from your phone (WhatsApp, SMS, email)',
      'Hold & resume bills when a customer forgets an item',
    ],
    art: '/assets/bill-saved.png',
    tint: 'green',
  },
  {
    id: 'stock',
    badge: 'Kirana Inventory',
    title: 'Smart Stock, Units & Expiry Guard',
    description:
      'Built for real kirana shelves. Buy rice in 25 kg bags and sell 500 g loose—stock converts automatically with batch expiry alerts 30 days ahead.',
    highlights: [
      'Auto starter Kirana categories by product name',
      'Low-stock & 30-day expiring batch alerts on Home',
      'Missing buying-price guard so profit is always right',
    ],
    art: '/assets/basket.png',
    tint: 'mango',
  },
  {
    id: 'khata',
    badge: 'Credit & Dues',
    title: 'Digital Khata & Collection Agents',
    description:
      'Never lose track of udhaar again. Every credit bill posts directly to the customer ledger with credit limits, partial payments, and agent tracking.',
    highlights: [
      'Part-cash + part-khata on the same bill',
      'Filter customers by amount owed (e.g. ₹500+)',
      'Dedicated field collection agent receipts',
    ],
    art: '/assets/khata.png',
    tint: 'blue',
  },
  {
    id: 'reports',
    badge: 'Owner Clarity',
    title: 'True Daily Profit & Books That Match',
    description:
      'Know how today is going against yesterday at the same hour. Daily cashbook, expenses, supplier dues, and profit reports are calculated from the same ledger.',
    highlights: [
      '7-day sales pulse & morning-to-night mood tracker',
      'Cashbook, supplier bills & shop expenses in one place',
      'Role-locked: cashiers see bills, only owners see profit',
    ],
    art: '/assets/reports.png',
    tint: 'lavender',
  },
  {
    id: 'offline',
    badge: 'Weak Network Ready',
    title: 'Keeps Working When the Net Drops',
    description:
      'Network gone in the middle of a busy evening? Products, prices and customers are saved on the phone, so you can still search, scan and build the bill. The bill is held safely and finished the moment the network returns.',
    highlights: [
      'Search, barcode scan and khata lookup work offline',
      'Held bills upload safely and are never counted twice',
      'Your data lives in the cloud, not only on one phone',
    ],
    art: '/assets/offline-ok.png',
    tint: 'green',
  },
  {
    id: 'team',
    badge: 'Multi-Device Control',
    title: 'Staff Roles & Remote Phone Lock',
    description:
      'Run billing from Android phones and a counter laptop together. Invite cashiers or collection agents with exact permissions—and block a lost phone in one tap.',
    highlights: [
      'Owner, Cashier & Collection Agent roles, plus custom roles',
      'Instant revoke/restore from the Phones screen',
      'Full audit log of every stock & bill change',
    ],
    art: '/assets/collection-agent.png',
    tint: 'tomato',
  },
];

export const SHOWCASE_TABS: ShowcaseTab[] = [
  {
    id: 'kirana',
    label: 'Kirana & General Store',
    headline: 'Clear evening rush queues in half the time',
    summary:
      'Most kirana bills repeat the same 30 staples—milk, atta, oil, dal, soaps. Yapaaram puts your top movers upfront and handles loose weight automatically.',
    metric: '3 taps',
    metricLabel: 'Average checkout for repeat items',
    art: '/assets/shopfront.png',
    steps: [
      {
        title: 'Scan or tap quick items',
        detail: 'Use phone camera barcode scan or 1-tap quick-sell shelf tiles.',
      },
      {
        title: 'Split Cash, UPI & Khata',
        detail: 'Take ₹200 UPI and put ₹140 on customer khata in one clean screen.',
      },
      {
        title: 'Send WhatsApp bill',
        detail: 'Customer gets a crisp digital receipt; stock and khata update together.',
      },
    ],
  },
  {
    id: 'medical',
    label: 'Medical Shop & Pharmacy',
    headline: 'Sell by the strip or the tablet, never an expired batch',
    summary:
      'Search medicines by brand or salt, bill the earliest-expiring batch automatically, and keep prescription, Schedule H1 and Schedule X registers ready for inspection.',
    metric: 'FEFO',
    metricLabel: 'Earliest-expiring batch is billed first',
    art: '/assets/bill-saved.png',
    steps: [
      {
        title: 'Receive the supplier bill',
        detail: 'Enter batch, expiry, MRP and free quantity once; stock and cost update together.',
      },
      {
        title: 'Bill by strip or loose tablet',
        detail:
          'Expired batches are blocked at the counter, and medicines that need a prescription ask for it.',
      },
      {
        title: 'Registers fill themselves',
        detail:
          'Prescription, H1 and X entries are written from the bill. Download the PDF any time.',
      },
    ],
  },
  {
    id: 'wholesale',
    label: 'Wholesale & Mandi Counter',
    headline: 'Track bags, cartons, supplier dues & field collections',
    summary:
      'Receive stock in cartons or 50 kg bags, sell in loose or wholesale packs, and send collection agents to recover dues with full accountability.',
    metric: 'One ledger',
    metricLabel: 'Bills, stock and khata always agree',
    art: '/assets/supplier-truck.png',
    steps: [
      {
        title: 'Record supplier purchase in seconds',
        detail: 'Buying cost updates weighted average cost automatically for accurate margins.',
      },
      {
        title: 'Set customer credit limits',
        detail: 'Instant warning before a party exceeds their allowed credit balance.',
      },
      {
        title: 'Assign collection agents',
        detail: 'Agents record doorstep cash/UPI collections; owners verify every rupee.',
      },
    ],
  },
  {
    id: 'multi',
    label: 'Growing & Multi-Counter Shops',
    headline: 'Phone at the aisle, computer at the billing desk',
    summary:
      'Use Yapaaram’s compact desktop workspace on your counter PC while helpers stock shelves or bill on Android phones—everything stays in sync.',
    metric: '1 tap',
    metricLabel: 'To block a lost or stolen staff phone',
    art: '/assets/sync-backup.png',
    steps: [
      {
        title: 'Invite staff by phone number',
        detail: 'Give cashiers billing-only access while keeping profit and cost private.',
      },
      {
        title: 'Watch live shop health from anywhere',
        detail: 'See today’s sales, cash received, low stock, and expiring batches on your phone.',
      },
      {
        title: 'Scale across branches',
        detail: 'Switch branches in one tap; each branch keeps its own stock and cashbook.',
      },
    ],
  },
];

const DISCOUNTS = { 3: '5', 6: '10', 12: '15' } as const;

/** Matches the plans sold in the app (Basic and Pro). Every feature is in every plan; plans differ by branches and people. */
export const PLANS: PlanTier[] = [
  {
    code: 'BASIC',
    name: 'Basic',
    tagline: 'For one shop with a small team',
    monthlyPrice: '299.00',
    cta: 'Start 14-day free trial',
    durationDiscounts: DISCOUNTS,
    limits: '1 branch · up to 3 people (owner included)',
    features: [
      'Unlimited bills, barcode scan & quick items',
      'Loose & packed stock with unit conversions',
      'Customer khata, supplier purchases & expenses',
      'GST or non-GST invoices, PDF bills to share',
      'Bills held safely when the network drops',
      'Daily sales, cashbook & profit reports',
      'Low-stock & expiry alerts',
      'Medical shop mode: batch & MRP, Rx and H1/X registers',
    ],
  },
  {
    code: 'PRO',
    name: 'Pro',
    tagline: 'For busy shops with more people or branches',
    monthlyPrice: '599.00',
    popular: true,
    cta: 'Start 14-day free trial',
    durationDiscounts: DISCOUNTS,
    limits: 'Up to 3 branches · up to 10 people',
    features: [
      'Everything in Basic',
      'Separate stock & cashbook for each branch',
      'Invite cashiers, collection agents & custom roles',
      'Field collections with agent receipts',
      'Phone control: block a lost phone in one tap',
    ],
  },
  {
    code: 'ULTRA_PRO',
    name: 'Ultra Pro',
    tagline: 'For chains and large shops that want AI help',
    monthlyPrice: '1499.00',
    contactOnly: true,
    cta: 'Talk to us',
    durationDiscounts: DISCOUNTS,
    limits: 'Up to 10 branches · unlimited people',
    features: [
      'Everything in Pro',
      'AI features (details coming soon)',
      'Priority support on WhatsApp',
    ],
  },
];

export const FAQS: FaqItem[] = [
  {
    question: 'Is there a free trial, and what happens after it?',
    answer:
      'Every new shop gets a 14-day free trial with all features. Pick Basic or Pro when it ends; you can pay monthly or for 3, 6 or 12 months at a discount.',
  },
  {
    question: 'I run a medical shop or pharmacy. Is Yapaaram for me?',
    answer:
      'Yes. Choose "Medical" when you sign up and the app switches to a pharmacy setup: medicines searchable by brand or salt, batch, expiry and MRP on every strip, selling by strip or loose tablet, the earliest-expiring batch billed first, prescriptions on the bill, Prescription, Schedule H1 and Schedule X registers with PDF export, and your drug licence and pharmacist printed on every bill.',
  },
  {
    question: 'I run a fertilizer, seed or pesticide shop. Is Yapaaram for me?',
    answer:
      'Yes. Choose "Fertilizer, seeds & pesticides" when you sign up. You get search by brand, composition or crop, batch and expiry on every bill with your licence numbers, crop kits, farmer credit till harvest with village-wise dues and WhatsApp reminders, a daily fertilizer stock register, a stock and rate board, and a check against your government PoS stock. It does not connect to the government PoS machine; you type the receipt number.',
  },
  {
    question: 'Does Yapaaram work when internet goes down?',
    answer:
      'Partly, and safely. Products, prices and customer khata are saved on your Android phone, so search, barcode scan and khata lookup keep working, and you can build the bill and hold it. Finishing a bill (stock, khata and the bill number) needs the network, so nothing is ever double-counted; held bills are finished as soon as it returns.',
  },
  {
    question: 'I sell loose items like 500 g rice or 250 ml oil. Can Yapaaram handle that?',
    answer:
      'Yes! You can buy a 25 kg bag from your supplier and sell in kg, 500 g, or 250 g packets. Yapaaram converts units automatically so your shelf stock and profit margin stay exact.',
  },
  {
    question: 'What if I am not registered for GST?',
    answer:
      'No problem. GST is completely optional—you can run clean non-GST retail bills today and turn on GST invoicing (with CGST/SGST breakdown) whenever your shop needs it.',
  },
  {
    question: 'Can my staff see my buying prices or daily profit?',
    answer:
      'No. Yapaaram enforces permissions on the server. Cashiers can bill and scan barcodes, while buying costs, profit figures, and financial reports stay visible only to the Owner and approved Managers.',
  },
  {
    question: 'What happens to my shop data if a phone is lost or stolen?',
    answer:
      'Your data is stored in the cloud, not only on the phone. Open the Phones screen from another device and tap "Block" to sign out and lock the lost phone immediately.',
  },
  {
    question: 'Can I use Yapaaram on both my Android phone and a counter computer?',
    answer:
      'Yes. Your subscription works on both the Android app and our counter desktop web workspace, and they share the same stock, bills, and khata.',
  },
];
