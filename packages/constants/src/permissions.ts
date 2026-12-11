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
  // food counters (menu, table orders and the kitchen screen)
  'menu.availability': 'Mark menu items sold out or available again',
  'order.read': 'See table orders',
  'order.accept': 'Accept a pay-at-counter order and send it to the kitchen',
  'order.cancel': 'Cancel a table order',
  'order.collect': 'Take payment for a table order and create its bill',
  'kot.read': 'See the kitchen order list',
  'kot.update': 'Mark kitchen orders as preparing or ready',
  'table.manage': 'Add tables, print table QR codes and make new ones',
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

/**
 * Extra role created for food counters: takes and accepts orders, bills, and marks items sold out.
 * No price changes, no discounts and no reports.
 */
export const FOOD_COUNTER_ROLE = {
  name: 'Counter (food)',
  description: 'Accepts table orders, collects payment, bills, and marks menu items sold out',
  permissions: [
    'product.read',
    'stock.read',
    'sale.create',
    'sale.read',
    'customer.read',
    'customer.manage',
    'menu.availability',
    'order.read',
    'order.accept',
    'order.cancel',
    'order.collect',
  ] as PermissionKey[],
};

/** Extra role for the kitchen phone: sees what to cook and marks it preparing or ready. Nothing else. */
export const FOOD_KITCHEN_ROLE = {
  name: 'Kitchen (KOT)',
  description: 'Sees kitchen orders and marks them preparing or ready; no prices, bills or reports',
  permissions: ['kot.read', 'kot.update'] as PermissionKey[],
};

/** Starter menu groups for a food counter. */
export const FOOD_STARTER_CATEGORIES = ['Puri', 'Chaat', 'Pav', 'Extras'] as const;

/** What a product is: stock that is bought and counted, or a dish made to order (never stock-counted). */
export const PRODUCT_KINDS = ['STOCK', 'MENU_ITEM'] as const;
export type ProductKind = (typeof PRODUCT_KINDS)[number];
