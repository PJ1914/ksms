/** What the pharmacy API returns (only the fields the screens use). Money and quantities are decimal strings. */

export interface MedicineHit {
  id: string;
  name: string;
  sku: string;
  baseUnit: { id: string; code: string };
  isMedicine: boolean;
  /** GST rate in percent set on the medicine ("0" when untaxed). */
  gstRatePercent?: string;
  genericName: string | null;
  strength: string | null;
  dosageForm: string | null;
  manufacturer: string | null;
  schedule: string;
  /** Agri shops: what kind of product it is (FERTILIZER, PESTICIDE, SEED, ...) and whether it is subsidised. */
  kind?: string;
  isSubsidised?: boolean;
  toxicityLabel?: string | null;
  crop?: string | null;
  variety?: string | null;
  stockBase: string;
  nextBatch: {
    id: string;
    batchNumber: string;
    expiry: string | null;
    mrp: string | null;
    mrpFactor: string | null;
  } | null;
  units: {
    unitId: string;
    code: string;
    factorToBase: string;
    isSaleUnit: boolean;
    isPurchaseUnit: boolean;
  }[];
}

export interface BatchRow {
  id: string;
  batchNumber: string;
  expiry: string | null;
  expired: boolean;
  quantityBase: string;
  mrp: string | null;
  mrpFactor: string | null;
  manufacturedOn: string | null;
  status: string;
}

export interface Licence {
  id: string;
  form: string;
  number: string;
  validUntil: string | null;
  isActive: boolean;
  expired: boolean;
}

export interface Pharmacist {
  id: string;
  name: string;
  registrationNo: string;
  councilState: string | null;
  isDefault: boolean;
  isActive: boolean;
}

export interface PharmacyHomeData {
  expiredBatches: number;
  expiredValue: string;
  expiringThisMonthBatches: number;
  expiringThisMonthValue: string;
  prescriptionsToday: number;
  licenceWarnings: Licence[];
  hasLicence: boolean;
}

export interface RegisterEntry {
  serial: number;
  kind: string;
  date: string;
  billNumber: string | null;
  productName: string;
  genericName: string | null;
  batchNumber: string | null;
  expiry: string | null;
  manufacturer: string | null;
  quantity: string;
  prescriberName: string | null;
  patientName: string | null;
  patientAddress: string | null;
}

export interface ExpiryRow {
  batchId: string;
  productId: string;
  name: string;
  batchNumber: string;
  expiry: string;
  quantityBase: string;
  unitCost: string;
  mrp: string | null;
  value: string;
  supplier: string | null;
  /** The purchase this batch came in on (for returning expired stock to the supplier). */
  purchaseId: string | null;
}

export interface Insights {
  days: number;
  from: string;
  to: string;
  revenue: string;
  bills: number;
  averageBill: string;
  previousRevenue: string;
  changePercent: string | null;
  series: { date: string; total: string; bills: number }[];
  topMedicines: { name: string; revenue: string; units: string }[];
  payments: { method: string; amount: string }[];
  schedules: { schedule: string; amount: string }[];
  expiryBands: { band: string; value: string; batches: number }[];
}
