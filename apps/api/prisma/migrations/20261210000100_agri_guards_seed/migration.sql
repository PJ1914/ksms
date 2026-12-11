-- Agri guards, units and permissions (hand-written; the tables are in 20261210000000_agri).

-- Value checks, the same style as the medical tables.
ALTER TABLE "product_agri_details"
  ADD CONSTRAINT "product_agri_details_kind_check"
    CHECK ("kind" IN ('FERTILIZER','MICRONUTRIENT','BIO_FERTILIZER','PESTICIDE','BIO_PESTICIDE','SEED','TOOL','OTHER')),
  ADD CONSTRAINT "product_agri_details_toxicity_check"
    CHECK ("toxicity_label" IS NULL OR "toxicity_label" IN ('RED','YELLOW','BLUE','GREEN')),
  ADD CONSTRAINT "product_agri_details_seed_class_check"
    CHECK ("seed_class" IS NULL OR "seed_class" IN ('CERTIFIED','TRUTHFUL','FOUNDATION'));

ALTER TABLE "crop_kit_items"
  ADD CONSTRAINT "crop_kit_items_quantity_check" CHECK ("quantity" > 0);

ALTER TABLE "suppliers"
  ADD CONSTRAINT "suppliers_return_window_check"
    CHECK ("return_window_days" IS NULL OR ("return_window_days" >= 0 AND "return_window_days" <= 730));

-- Agri licences live in branch_drug_licences: allow their forms beside the drug licence forms.
ALTER TABLE "branch_drug_licences" DROP CONSTRAINT "branch_drug_licences_form_check";
ALTER TABLE "branch_drug_licences"
  ADD CONSTRAINT "branch_drug_licences_form_check"
    CHECK ("form" IN ('FORM_20','FORM_21','FORM_20B','FORM_21B','OTHER','FERTILIZER','PESTICIDE','SEED'));

-- The PoS check history can never be edited or removed (corrections are a new check).
CREATE TRIGGER pos_stock_checks_append_only
  BEFORE UPDATE OR DELETE ON "pos_stock_checks"
  FOR EACH ROW EXECUTE FUNCTION ksms_prevent_modification();
CREATE TRIGGER pos_stock_checks_no_truncate
  BEFORE TRUNCATE ON "pos_stock_checks"
  FOR EACH STATEMENT EXECUTE FUNCTION ksms_prevent_modification();

-- Extra units for agri inputs (global). Bags, kilograms, litres, bottles and pouches already exist.
INSERT INTO "units_of_measurement" ("id", "code", "name", "dimension", "is_packaging", "standard_factor") VALUES
  (gen_random_uuid(), 'PACKET', 'Packet', 'COUNT', true, NULL),
  (gen_random_uuid(), 'DRUM',   'Drum',   'COUNT', true, NULL)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "permissions" ("id", "key", "module", "description") VALUES
  (gen_random_uuid(), 'agri.manage', 'agri', 'Manage agri licences, product details, kits and the PoS stock check'),
  (gen_random_uuid(), 'agri.register.read', 'agri', 'View and print agri registers, the stock board and reports')
ON CONFLICT ("key") DO NOTHING;
