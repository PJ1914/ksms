-- Medical shop (pharmacy) support. Everything is nullable or defaulted: kirana shops are untouched.
-- Reversible: drop the new tables/columns/triggers and delete the seeded units and permissions.
-- Risk: pharmacy_register_entries becomes append-only (Rule 65 registers are never edited).

ALTER TABLE "products"
  ADD COLUMN "price_source" TEXT NOT NULL DEFAULT 'CATALOGUE',
  ADD COLUMN "default_discount_percent" DECIMAL(7,4),
  ADD CONSTRAINT "products_price_source_check" CHECK ("price_source" IN ('CATALOGUE', 'BATCH_MRP')),
  ADD CONSTRAINT "products_default_discount_check"
    CHECK ("default_discount_percent" IS NULL OR ("default_discount_percent" >= 0 AND "default_discount_percent" <= 100));

ALTER TABLE "inventory_batches"
  ADD COLUMN "mrp" DECIMAL(14,2),
  ADD COLUMN "mrp_factor" DECIMAL(18,6),
  ADD COLUMN "manufactured_on" DATE,
  ADD CONSTRAINT "inventory_batches_mrp_check" CHECK ("mrp" IS NULL OR "mrp" >= 0),
  ADD CONSTRAINT "inventory_batches_mrp_factor_check" CHECK ("mrp_factor" IS NULL OR "mrp_factor" > 0);

ALTER TABLE "purchase_items"
  ADD COLUMN "mrp" DECIMAL(14,2),
  ADD COLUMN "manufactured_on" DATE,
  ADD COLUMN "free_quantity" DECIMAL(14,3) NOT NULL DEFAULT 0,
  ADD CONSTRAINT "purchase_items_free_quantity_check" CHECK ("free_quantity" >= 0);

ALTER TABLE "suppliers" ADD COLUMN "drug_licence_number" TEXT;

ALTER TABLE "sale_items"
  ADD COLUMN "batch_id" UUID,
  ADD COLUMN "batch_number_snapshot" TEXT,
  ADD COLUMN "expiry_snapshot" DATE,
  ADD COLUMN "manufacturer_snapshot" TEXT,
  ADD COLUMN "schedule_snapshot" TEXT;

CREATE TABLE "branch_drug_licences" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "form" TEXT NOT NULL,
  "number" TEXT NOT NULL,
  "valid_until" DATE,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  CONSTRAINT "branch_drug_licences_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "branch_drug_licences_form_check" CHECK ("form" IN ('FORM_20','FORM_21','FORM_20B','FORM_21B','OTHER'))
);
CREATE UNIQUE INDEX "branch_drug_licences_branch_id_form_number_key" ON "branch_drug_licences"("branch_id","form","number");
CREATE INDEX "branch_drug_licences_organization_id_branch_id_idx" ON "branch_drug_licences"("organization_id","branch_id");

CREATE TABLE "branch_pharmacists" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "registration_no" TEXT NOT NULL,
  "council_state" TEXT,
  "user_id" UUID,
  "is_default" BOOLEAN NOT NULL DEFAULT false,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  CONSTRAINT "branch_pharmacists_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "branch_pharmacists_organization_id_branch_id_idx" ON "branch_pharmacists"("organization_id","branch_id");

CREATE TABLE "product_drug_details" (
  "product_id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "generic_name" TEXT NOT NULL,
  "strength" TEXT,
  "dosage_form" TEXT,
  "manufacturer" TEXT,
  "schedule" TEXT NOT NULL DEFAULT 'NONE',
  "pack_size" TEXT,
  "storage" TEXT NOT NULL DEFAULT 'NORMAL',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  CONSTRAINT "product_drug_details_pkey" PRIMARY KEY ("product_id"),
  CONSTRAINT "product_drug_details_product_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "product_drug_details_schedule_check" CHECK ("schedule" IN ('NONE','G','C','H','H1','X')),
  CONSTRAINT "product_drug_details_storage_check" CHECK ("storage" IN ('NORMAL','COLD'))
);
CREATE INDEX "product_drug_details_organization_id_generic_name_idx" ON "product_drug_details"("organization_id","generic_name");

CREATE TABLE "prescribers" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "registration_no" TEXT,
  "clinic" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  CONSTRAINT "prescribers_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "prescribers_organization_id_name_registration_no_key" ON "prescribers"("organization_id","name","registration_no");
CREATE INDEX "prescribers_organization_id_name_idx" ON "prescribers"("organization_id","name");

CREATE TABLE "prescriptions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "sale_id" UUID NOT NULL,
  "prescriber_id" UUID,
  "prescriber_name" TEXT NOT NULL,
  "prescriber_reg_no" TEXT,
  "patient_name" TEXT NOT NULL,
  "patient_address" TEXT NOT NULL,
  "patient_age" TEXT,
  "prescription_date" DATE NOT NULL,
  "pharmacist_id" UUID,
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  CONSTRAINT "prescriptions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "prescriptions_sale_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "prescriptions_sale_id_key" ON "prescriptions"("sale_id");
CREATE INDEX "prescriptions_organization_id_branch_id_created_at_idx" ON "prescriptions"("organization_id","branch_id","created_at");

CREATE TABLE "pharmacy_register_entries" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "register" TEXT NOT NULL,
  "serial" INTEGER NOT NULL,
  "kind" TEXT NOT NULL DEFAULT 'SUPPLY',
  "entry_date" DATE NOT NULL,
  "sale_id" UUID,
  "sale_item_id" UUID,
  "product_id" UUID NOT NULL,
  "product_name" TEXT NOT NULL,
  "generic_name" TEXT,
  "batch_number" TEXT,
  "expiry_date" DATE,
  "manufacturer" TEXT,
  "quantity" DECIMAL(14,3) NOT NULL,
  "prescriber_name" TEXT,
  "patient_name" TEXT,
  "patient_address" TEXT,
  "supplier_name" TEXT,
  "bill_number" TEXT,
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  CONSTRAINT "pharmacy_register_entries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "pharmacy_register_entries_register_check" CHECK ("register" IN ('RX','H1','X')),
  CONSTRAINT "pharmacy_register_entries_kind_check" CHECK ("kind" IN ('SUPPLY','REVERSAL','RECEIPT'))
);
CREATE UNIQUE INDEX "pharmacy_register_entries_serial_key" ON "pharmacy_register_entries"("organization_id","branch_id","register","serial");
CREATE INDEX "pharmacy_register_entries_date_idx" ON "pharmacy_register_entries"("organization_id","branch_id","register","entry_date");

CREATE TABLE "pharmacy_register_counters" (
  "organization_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "register" TEXT NOT NULL,
  "next_number" INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT "pharmacy_register_counters_pkey" PRIMARY KEY ("branch_id","register")
);

CREATE TRIGGER pharmacy_register_entries_append_only
  BEFORE UPDATE OR DELETE ON "pharmacy_register_entries"
  FOR EACH ROW EXECUTE FUNCTION ksms_prevent_modification();
CREATE TRIGGER pharmacy_register_entries_no_truncate
  BEFORE TRUNCATE ON "pharmacy_register_entries"
  FOR EACH STATEMENT EXECUTE FUNCTION ksms_prevent_modification();

-- Medicine units (global). TAB and CAP are counts; the others are packaging sized per product.
INSERT INTO "units_of_measurement" ("id", "code", "name", "dimension", "is_packaging", "standard_factor") VALUES
  (gen_random_uuid(), 'TAB',     'Tablet',   'COUNT', false, 1),
  (gen_random_uuid(), 'CAP',     'Capsule',  'COUNT', false, 1),
  (gen_random_uuid(), 'STRIP',   'Strip',    'COUNT', true, NULL),
  (gen_random_uuid(), 'VIAL',    'Vial',     'COUNT', true, NULL),
  (gen_random_uuid(), 'AMPOULE', 'Ampoule',  'COUNT', true, NULL),
  (gen_random_uuid(), 'TUBE',    'Tube',     'COUNT', true, NULL),
  (gen_random_uuid(), 'SACHET',  'Sachet',   'COUNT', true, NULL),
  (gen_random_uuid(), 'KIT',     'Kit',      'COUNT', true, NULL)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "permissions" ("id", "key", "module", "description") VALUES
  (gen_random_uuid(), 'pharmacy.manage', 'pharmacy', 'Manage drug licences, pharmacists and medicine details'),
  (gen_random_uuid(), 'pharmacy.dispense', 'pharmacy', 'Sell prescription medicines (Schedule C, H, H1)'),
  (gen_random_uuid(), 'pharmacy.schedule_x', 'pharmacy', 'Sell and receive Schedule X drugs'),
  (gen_random_uuid(), 'pharmacy.register.read', 'pharmacy', 'View and print pharmacy registers and reports')
ON CONFLICT ("key") DO NOTHING;
