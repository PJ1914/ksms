/** Shapes the agri API returns (see apps/api/src/modules/agri). Money and quantities are decimal strings. */

export interface AgriLicence {
  id: string;
  form: string;
  number: string;
  validUntil: string | null;
  isActive: boolean;
  expired: boolean;
}

export interface AgriSettings {
  requirePosReceipt: boolean;
  requireFarmer: boolean;
  seasons: { kharif: { from: number; to: number }; rabi: { from: number; to: number } };
  reminderTemplate: string;
}

export interface AgriDetails {
  productId: string;
  kind: string;
  composition: string | null;
  formulation: string | null;
  manufacturer: string | null;
  registrationNo: string | null;
  toxicityLabel: string | null;
  crop: string | null;
  variety: string | null;
  seedClass: string | null;
  isSubsidised: boolean;
  packSize: string | null;
  cropsUsedFor: string[];
  usesMrp: boolean;
  hsnCode: string | null;
  gstRatePercent: string | null;
}

export interface AgriHomeData {
  todaySales: string;
  todayBills: number;
  expiredBatches: number;
  expiredValue: string;
  expiringThisMonthBatches: number;
  expiringThisMonthValue: string;
  returnWindow: { batches: number; value: string };
  lowStockCount: number;
  duesAtHarvestThisMonth: string;
  topVillages: VillageDue[];
  licenceWarnings: AgriLicence[];
  hasLicence: boolean;
}

export interface VillageDue {
  village: string;
  farmers: number;
  totalDue: string;
  nextDueDate: string | null;
  overdue: boolean;
}

export interface FarmerDue {
  id: string;
  name: string;
  phone: string | null;
  balance: string;
  creditLimit: string | null;
  nextDueDate: string | null;
  overdue: boolean;
}

export interface KitItem {
  productId: string;
  unitId: string;
  quantity: string;
  productName: string;
  unitCode: string;
}

export interface Kit {
  id: string;
  name: string;
  crop: string | null;
  notes: string | null;
  isActive: boolean;
  items: KitItem[];
}

export interface FormNRow {
  productId: string;
  product: string;
  unit: string;
  date: string;
  opening: string;
  received: string;
  returned: string;
  sold: string;
  other: string;
  closing: string;
  suppliers: string | null;
}

export interface BoardRow {
  productId: string;
  name: string;
  kind: string;
  unit: string;
  openingStock: string;
  inStock: string;
  mrp: string | null;
  mrpPack: string | null;
  pricePerUnit: string | null;
}

export interface SeedRow {
  crop: string;
  variety: string;
  opening: string;
  purchased: string;
  sold: string;
  other: string;
  closing: string;
}

export interface DealerRow {
  date: string;
  billNumber: string;
  dealer: string;
  dealerLicenceNo: string | null;
  product: string;
  batchNumber: string | null;
  expiry: string | null;
  quantity: string;
  unit: string;
  rate: string;
  total: string;
}

export interface ExpiryRow {
  batchId: string;
  productId: string;
  name: string;
  batchNumber: string;
  expiry: string;
  quantityBase: string;
  value: string;
  supplier: string | null;
  returnWindowDays: number | null;
  returnBy: string | null;
  returnOpen: boolean;
}

export interface WrittenOffRow {
  date: string;
  product: string;
  batchNumber: string | null;
  expiry: string | null;
  what: string;
  quantity: string;
  reason: string | null;
}

export interface PosCheckItem {
  productId: string;
  name: string;
  unit: string;
  appQuantity: string;
  lastCheckDate: string | null;
  lastPosQuantity: string | null;
  lastDifference: string | null;
}

export interface PosCheckRow {
  id: string;
  date: string;
  productId: string;
  productName: string;
  appQuantity: string;
  posQuantity: string;
  difference: string;
  note: string | null;
}

export interface GstRow {
  ratePercent: string;
  hsn: string | null;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  total: string;
}

export interface AgriInsights {
  days: number;
  from: string;
  to: string;
  revenue: string;
  bills: number;
  averageBill: string;
  previousRevenue: string;
  changePercent: string | null;
  series: { date: string; total: string; bills: number }[];
  topItems: { name: string; revenue: string; units: string }[];
  topCrops: { crop: string; revenue: string }[];
  payments: { method: string; amount: string }[];
  expiryBands: { band: string; value: string; batches: number }[];
  credit: { given: string; collected: string };
}

export interface SearchHit {
  id: string;
  name: string;
  kind: string;
  genericName: string | null;
  manufacturer: string | null;
  baseUnit: { id: string; code: string };
  units: {
    unitId: string;
    code: string;
    factorToBase: string;
    isSaleUnit: boolean;
    isPurchaseUnit: boolean;
  }[];
}

export interface BatchStockRow {
  batchId: string;
  name: string;
  batchNumber: string;
  expiry: string | null;
  mrp: string | null;
  quantityBase: string;
  value: string;
}

export interface PurchaseRow {
  date: string;
  purchaseNumber: string;
  supplierBillNo: string | null;
  supplier: string;
  product: string;
  batchNumber: string | null;
  expiry: string | null;
  quantity: string;
  freeQuantity: string;
}
