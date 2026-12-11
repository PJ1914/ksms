/**
 * Permission catalogue. Keys are `<resource>.<action>`. The API enforces them; the mobile app only
 * uses them to hide controls (never as security).
 */
export const PERMISSIONS = {
  // catalogue & stock
  'product.read': 'View products',
  'product.manage': 'Create, edit and deactivate products, prices and units',
  'category.manage': 'Manage product categories',
  'stock.read': 'View stock balances and movements',
  'stock.adjust': 'Adjust stock (damage, expiry, count corrections)',
  'stock.override_negative': 'Sell or adjust below zero stock (audited)',
  // procurement
  'purchase.read': 'View purchases',
  'purchase.create': 'Create and receive purchases',
  'purchase.cancel': 'Cancel purchases and process purchase returns',
  'supplier.read': 'View suppliers and supplier ledger',
  'supplier.manage': 'Create and edit suppliers',
  'supplier.payment': 'Record supplier payments',
  // sales
  'sale.create': 'Create sales (POS)',
  'sale.read': 'View sales and invoices',
  'sale.cancel': 'Cancel completed sales',
  'sale.return': 'Process sale returns',
  'discount.apply': 'Apply discounts within the role limit',
  'discount.override_limit': 'Apply discounts above the role limit',
  'price.override': 'Change the selling price at billing time',
  // customers & collections
  'customer.read': 'View customers',
  'customer.manage': 'Create and edit customers',
  'khata.adjust': 'Reduce a customer khata or set an opening balance by hand (no cash received)',
  'credit.override_limit': 'Sell on credit beyond the customer credit limit',
  'ledger.read': 'View customer ledgers',
  'collection.read': 'View collections',
  'collection.create': 'Record customer collections',
  'collection.assign': 'Manage collection agents and assignments',
  // finance
  'expense.read': 'View expenses',
  'expense.create': 'Record and cancel expenses',
  'cashbook.read': 'View the cashbook',
  'cashbook.manage': 'Record cash in/out entries',
  'closing.manage': 'Perform daily cash closing',
  // reports
  'report.sales': 'View sales reports',
  'report.purchases': 'View purchase reports',
  'report.inventory': 'View inventory reports',
  'report.financial': 'View financial reports and dashboard',
  'report.profit': 'View profit reports',
  'system.reconcile': 'Run the consistency checks (stock, sales, money, khata, suppliers)',
  // administration
  'organization.read': 'View shop settings',
  'organization.manage': 'Change shop, GST and invoice settings',
  'branch.read': 'View branches',
  'branch.manage': 'Create and edit branches',
  'employee.read': 'View employees',
  'employee.manage': 'Change employee roles, branches and status',
  'invitation.manage': 'Invite and revoke employee invitations',
  'role.read': 'View roles and permissions',
  'role.manage': 'Create and edit roles',
  'audit.read': 'View the audit log',
  'backup.manage': 'Manage backups and sync status',
  // support (ADMIN_PANEL.md Phase D): Owner always; staff only when the owner grants it
  'support.create': 'Raise support tickets and see your own',
  'support.read': 'See every support ticket of the shop',
  // medical shops (pharmacy)
  'pharmacy.manage': 'Manage drug licences, pharmacists and medicine details',
  'pharmacy.dispense': 'Sell prescription medicines (Schedule C, H, H1)',
  'pharmacy.schedule_x': 'Sell and receive Schedule X drugs',
  'pharmacy.register.read': 'View and print pharmacy registers and reports',
  // agri shops (fertilizer, seeds and pesticides)
  'agri.manage': 'Manage agri licences, product details, kits and the PoS stock check',
  'agri.register.read': 'View and print agri registers, the stock board and reports',
  // food counters (menu, orders, kitchen)
  'order.read': 'See orders',
  'order.accept': 'Accept a pay-at-counter order (sends it to the kitchen)',
  'order.cancel': 'Cancel an order',
  'order.collect': 'Take payment for an order and create its bill',
  'kot.read': 'See the kitchen list',
  'kot.update': 'Mark an order Preparing or Ready',
  'table.manage': 'Add tables, print QR codes, make a new QR',
} as const;

export type PermissionKey = keyof typeof PERMISSIONS;
export const ALL_PERMISSION_KEYS = Object.keys(PERMISSIONS) as PermissionKey[];

const without = (...excluded: PermissionKey[]): PermissionKey[] =>
  ALL_PERMISSION_KEYS.filter((k) => !excluded.includes(k));

/**
 * Default permissions for the system roles created with every organization.
 * Owner is treated as "all permissions" by the API regardless of this list.
 */
export const SYSTEM_ROLE_PERMISSIONS: Record<
  'Owner' | 'Manager' | 'Cashier' | 'Collection Agent',
  PermissionKey[]
> = {
  Owner: [...ALL_PERMISSION_KEYS],
  Manager: without(
    'organization.manage',
    'branch.manage',
    'employee.manage',
    'role.manage',
    'backup.manage',
    'audit.read',
    'system.reconcile',
    'support.create',
    'support.read',
  ),
  Cashier: [
    'product.read',
    'stock.read',
    'sale.create',
    'sale.read',
    'discount.apply',
    'customer.read',
    'customer.manage',
  ],
  'Collection Agent': ['customer.read', 'ledger.read', 'collection.read', 'collection.create'],
};

export const SYSTEM_ROLE_DESCRIPTIONS: Record<keyof typeof SYSTEM_ROLE_PERMISSIONS, string> = {
  Owner: 'Full access to everything',
  Manager: 'Operational and financial access; cannot change shop settings, roles or employees',
  Cashier: 'Billing (POS) and customer lookup',
  'Collection Agent': 'Assigned collections and payment recording',
};

/** Extra role created for medical shops: billing plus prescription medicines and the registers. */
export const PHARMACIST_ROLE = {
  name: 'Pharmacist',
  description:
    'Registered pharmacist: billing, prescription medicines, registers and expiry reports',
  permissions: [
    'product.read',
    'stock.read',
    'stock.adjust',
    'purchase.read',
    'sale.create',
    'sale.read',
    'sale.return',
    'discount.apply',
    'customer.read',
    'customer.manage',
    'report.inventory',
    'pharmacy.dispense',
    'pharmacy.register.read',
  ] as PermissionKey[],
};

/** Extra role created for agri shops: billing and farmer khata; cannot change prices. */
export const AGRI_COUNTER_ROLE = {
  name: 'Counter staff (agri)',
  description: 'Bills farmers and looks up their khata; cannot change prices or give discounts',
  permissions: [
    'product.read',
    'stock.read',
    'sale.create',
    'sale.read',
    'customer.read',
    'customer.manage',
    'ledger.read',
  ] as PermissionKey[],
};

/** Starter product categories for a fertilizer, seeds and pesticides shop. */
export const AGRI_STARTER_CATEGORIES = [
  'Chemical Fertilizers',
  'Micronutrients',
  'Bio Fertilizers',
  'Insecticides',
  'Fungicides',
  'Herbicides',
  'Bio Pesticides',
  'Seeds',
  'Farm Tools & Sprayers',
] as const;

/** Licence forms a branch can hold. Agri forms live beside the drug licence forms (one table). */
export const AGRI_LICENCE_FORMS = ['FERTILIZER', 'PESTICIDE', 'SEED', 'OTHER'] as const;
export type AgriLicenceForm = (typeof AGRI_LICENCE_FORMS)[number];

/** What a product is, for an agri shop. */
export const AGRI_KINDS = [
  'FERTILIZER',
  'MICRONUTRIENT',
  'BIO_FERTILIZER',
  'PESTICIDE',
  'BIO_PESTICIDE',
  'SEED',
  'TOOL',
  'OTHER',
] as const;
export type AgriKind = (typeof AGRI_KINDS)[number];

/** Starter product categories for a medical shop. */
export const MEDICAL_STARTER_CATEGORIES = [
  'Tablets & Capsules',
  'Syrups',
  'Injections',
  'Ointments',
  'OTC & Wellness',
  'Baby Care',
  'Surgicals',
  'Devices',
] as const;

/** Extra roles created for food counters. */
export const FOOD_COUNTER_ROLE = {
  name: 'Counter (food)',
  description: 'Takes and bills orders at the counter; cannot change prices or see reports',
  permissions: [
    'product.read',
    'order.read',
    'order.accept',
    'order.cancel',
    'order.collect',
    'table.manage',
    'sale.create',
    'sale.read',
    'customer.read',
    'customer.manage',
  ] as PermissionKey[],
};

/** Kitchen screen only: sees the kitchen list and marks orders Preparing or Ready. */
export const FOOD_KITCHEN_ROLE = {
  name: 'Kitchen (KOT)',
  description: 'Sees the kitchen list and marks orders Preparing or Ready; nothing else',
  permissions: ['kot.read', 'kot.update'] as PermissionKey[],
};

export const FOOD_ROLES = [FOOD_COUNTER_ROLE, FOOD_KITCHEN_ROLE] as const;

/** Starter menu groups for a food counter. */
export const FOOD_STARTER_CATEGORIES = ['Puri', 'Chaat', 'Pav', 'Extras'] as const;

/** A product is counted stock (default) or a menu item that is made to order and never stock-counted. */
export const PRODUCT_KINDS = ['STOCK', 'MENU_ITEM'] as const;
export type ProductKind = (typeof PRODUCT_KINDS)[number];

/** The starter menu the owner only checks. `options` replace `price` when an item has plate / single prices. */
export interface StarterMenuItem {
  group: (typeof FOOD_STARTER_CATEGORIES)[number];
  name: string;
  price?: string;
  options?: { unit: 'PLATE' | 'SINGLE'; price: string }[];
}

export const FOOD_STARTER_MENU: readonly StarterMenuItem[] = [
  { group: 'Puri', name: 'Pani Puri (7 pcs)', price: '20' },
  { group: 'Puri', name: 'Dahi Puri', price: '40' },
  { group: 'Puri', name: 'Masala Puri', price: '40' },
  { group: 'Puri', name: 'Sev Puri', price: '40' },
  { group: 'Puri', name: 'Sweet Puri', price: '40' },
  { group: 'Puri', name: 'Bhel Puri', price: '40' },
  { group: 'Puri', name: 'Spl. Dahi Bhel Puri', price: '50' },
  { group: 'Chaat', name: 'Aalu Chaat', price: '40' },
  { group: 'Chaat', name: 'Cutlet Chaat', price: '40' },
  { group: 'Chaat', name: 'Samosa Chaat', price: '40' },
  { group: 'Chaat', name: 'Dahi Papad', price: '40' },
  { group: 'Chaat', name: 'Papdi Chaat', price: '40' },
  { group: 'Chaat', name: 'Delhi Tikki', price: '60' },
  { group: 'Chaat', name: 'Spl. Butter Chaat', price: '70' },
  // price to confirm with the owner: 1/2 Chaat costs more than a full chaat on his board
  { group: 'Chaat', name: '1/2 Chaat', price: '70' },
  {
    group: 'Pav',
    name: 'Wada Pav',
    options: [
      { unit: 'PLATE', price: '60' },
      { unit: 'SINGLE', price: '35' },
    ],
  },
  { group: 'Pav', name: 'Pav Bhaji', price: '60' },
  { group: 'Pav', name: 'Butter Pav Bhaji', price: '70' },
  { group: 'Pav', name: 'Masala Pav Bhaji', price: '80' },
  { group: 'Pav', name: 'Cheese Pav Bhaji', price: '80' },
  { group: 'Pav', name: 'Paneer Pav Bhaji', price: '80' },
  { group: 'Extras', name: 'Extra Pav (2 pcs)', price: '30' },
  { group: 'Extras', name: 'Extra Bhaji', price: '30' },
  { group: 'Extras', name: 'Pani Puri (Take Away)', price: '40' },
];

/**
 * Suggested recipes for the starter menu: ROUGH guesses of the raw stock one serving uses, so the owner has
 * something to correct. They are never saved or used for stock until the owner confirms them dish by dish.
 * `raw` is a plain name the app matches against the shop's own raw items; `unit` is G, ML or PCS.
 */
export interface SuggestedIngredient {
  raw: string;
  quantity: string;
  unit: 'G' | 'ML' | 'PCS';
}
export interface SuggestedRecipe {
  /** Menu item name; `option` is set only for items sold as plate / single. */
  name: string;
  option?: 'PLATE' | 'SINGLE';
  ingredients: SuggestedIngredient[];
}

const puri = (n: number): SuggestedIngredient => ({
  raw: 'Puri',
  quantity: String(n),
  unit: 'PCS',
});
const chutneys: SuggestedIngredient[] = [
  { raw: 'Green chutney', quantity: '15', unit: 'ML' },
  { raw: 'Tamarind chutney', quantity: '15', unit: 'ML' },
];
const curd = (g: number): SuggestedIngredient => ({ raw: 'Curd', quantity: String(g), unit: 'G' });
const sev = (g: number): SuggestedIngredient => ({ raw: 'Sev', quantity: String(g), unit: 'G' });
const potato = (g: number): SuggestedIngredient => ({
  raw: 'Potato',
  quantity: String(g),
  unit: 'G',
});
const onion = (g: number): SuggestedIngredient => ({
  raw: 'Onion',
  quantity: String(g),
  unit: 'G',
});
const pav = (n: number): SuggestedIngredient => ({ raw: 'Pav', quantity: String(n), unit: 'PCS' });
const butter = (g: number): SuggestedIngredient => ({
  raw: 'Butter',
  quantity: String(g),
  unit: 'G',
});
const bhajiMix = (g: number): SuggestedIngredient => ({
  raw: 'Bhaji mix',
  quantity: String(g),
  unit: 'G',
});
const oil = (ml: number): SuggestedIngredient => ({ raw: 'Oil', quantity: String(ml), unit: 'ML' });

export const FOOD_STARTER_RECIPES: readonly SuggestedRecipe[] = [
  {
    name: 'Pani Puri (7 pcs)',
    ingredients: [puri(7), potato(40), { raw: 'Pani', quantity: '120', unit: 'ML' }],
  },
  { name: 'Dahi Puri', ingredients: [puri(6), potato(40), curd(40), sev(10), ...chutneys] },
  { name: 'Masala Puri', ingredients: [puri(6), potato(40), onion(20), sev(10), ...chutneys] },
  { name: 'Sev Puri', ingredients: [puri(6), potato(40), onion(20), sev(20), ...chutneys] },
  {
    name: 'Sweet Puri',
    ingredients: [
      puri(6),
      potato(40),
      sev(10),
      { raw: 'Tamarind chutney', quantity: '30', unit: 'ML' },
    ],
  },
  {
    name: 'Bhel Puri',
    ingredients: [
      { raw: 'Puffed rice', quantity: '60', unit: 'G' },
      onion(20),
      potato(30),
      sev(20),
      ...chutneys,
    ],
  },
  {
    name: 'Spl. Dahi Bhel Puri',
    ingredients: [
      { raw: 'Puffed rice', quantity: '60', unit: 'G' },
      onion(20),
      potato(30),
      curd(50),
      sev(25),
      ...chutneys,
    ],
  },
  { name: 'Aalu Chaat', ingredients: [potato(150), onion(20), oil(20), ...chutneys] },
  { name: 'Cutlet Chaat', ingredients: [potato(120), curd(30), sev(10), oil(20), ...chutneys] },
  {
    name: 'Samosa Chaat',
    ingredients: [{ raw: 'Samosa', quantity: '1', unit: 'PCS' }, curd(40), sev(15), ...chutneys],
  },
  {
    name: 'Dahi Papad',
    ingredients: [{ raw: 'Papad', quantity: '2', unit: 'PCS' }, curd(60), onion(20), sev(10)],
  },
  {
    name: 'Papdi Chaat',
    ingredients: [
      { raw: 'Papdi', quantity: '8', unit: 'PCS' },
      potato(40),
      curd(40),
      sev(10),
      ...chutneys,
    ],
  },
  { name: 'Delhi Tikki', ingredients: [potato(150), oil(25), curd(30), ...chutneys] },
  {
    name: 'Spl. Butter Chaat',
    ingredients: [potato(150), butter(15), curd(40), sev(15), ...chutneys],
  },
  { name: '1/2 Chaat', ingredients: [potato(80), curd(20), sev(8), ...chutneys] },
  {
    name: 'Wada Pav',
    option: 'PLATE',
    ingredients: [{ raw: 'Wada', quantity: '2', unit: 'PCS' }, pav(2), oil(10)],
  },
  {
    name: 'Wada Pav',
    option: 'SINGLE',
    ingredients: [{ raw: 'Wada', quantity: '1', unit: 'PCS' }, pav(1), oil(5)],
  },
  { name: 'Pav Bhaji', ingredients: [pav(2), potato(120), butter(10), onion(20), bhajiMix(30)] },
  {
    name: 'Butter Pav Bhaji',
    ingredients: [pav(2), potato(120), butter(25), onion(20), bhajiMix(30)],
  },
  {
    name: 'Masala Pav Bhaji',
    ingredients: [pav(2), potato(120), butter(15), onion(30), bhajiMix(40)],
  },
  {
    name: 'Cheese Pav Bhaji',
    ingredients: [
      pav(2),
      potato(120),
      butter(15),
      onion(20),
      bhajiMix(30),
      { raw: 'Cheese', quantity: '25', unit: 'G' },
    ],
  },
  {
    name: 'Paneer Pav Bhaji',
    ingredients: [
      pav(2),
      potato(100),
      butter(15),
      onion(20),
      bhajiMix(30),
      { raw: 'Paneer', quantity: '40', unit: 'G' },
    ],
  },
  { name: 'Extra Pav (2 pcs)', ingredients: [pav(2), butter(5)] },
  { name: 'Extra Bhaji', ingredients: [potato(100), butter(10), onion(15), bhajiMix(25)] },
  {
    name: 'Pani Puri (Take Away)',
    ingredients: [puri(7), potato(40), { raw: 'Pani', quantity: '120', unit: 'ML' }],
  },
];
