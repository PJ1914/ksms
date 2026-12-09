-- Shared medicine catalogue (ADR-002, docs/architecture/MEDICINE_CATALOGUE.md).
-- Reference data shared by every shop: brand, company, salts with strength, form and pack. NO prices, batches,
-- expiry or any shop data, and no organization_id (deliberate exception to "every tenant query filters by
-- organization_id"; see ADR-002). Shops never write here: picking a medicine COPIES it into their own products.
--
-- The tables are empty after this migration. They are filled only by the import command
-- (pnpm --filter @ksms/api catalogue:import), never at app start.
-- Read-only for the app: a trigger rejects every write unless the import command switched it on for its own
-- transaction (SET LOCAL ksms.catalogue_import = 'on').
-- Reversible: drop the six tables and the guard function. Nothing else references them.

CREATE TABLE "medicine_catalogue_companies" (
  "id" SERIAL NOT NULL,
  "name" TEXT NOT NULL,
  CONSTRAINT "medicine_catalogue_companies_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "medicine_catalogue_companies_name_key" ON "medicine_catalogue_companies"("name");

CREATE TABLE "medicine_catalogue_packs" (
  "id" SERIAL NOT NULL,
  "label" TEXT NOT NULL,
  "container" TEXT NOT NULL,
  "quantity" DECIMAL(12,3),
  "unit" TEXT NOT NULL,
  CONSTRAINT "medicine_catalogue_packs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "medicine_catalogue_packs_label_key" ON "medicine_catalogue_packs"("label");

CREATE TABLE "medicine_catalogue_substances" (
  "id" SERIAL NOT NULL,
  "name" TEXT NOT NULL,
  -- No schedule column: suggestions come from the reviewed list in the API code (domain/schedules.ts) at read
  -- time, so a schedule change ships with a deploy and never needs a re-import.
  CONSTRAINT "medicine_catalogue_substances_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "medicine_catalogue_substances_name_key" ON "medicine_catalogue_substances"("name");
CREATE INDEX "medicine_catalogue_substances_key_trgm_idx" ON "medicine_catalogue_substances"
  USING gin ((regexp_replace(lower("name"), '[^a-z0-9]+', '', 'g')) public.gin_trgm_ops);

CREATE TABLE "medicine_catalogue_compositions" (
  "id" SERIAL NOT NULL,
  "text" TEXT NOT NULL,
  -- only two salts were available in the source; a third may be missing
  "incomplete" BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "medicine_catalogue_compositions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "medicine_catalogue_compositions_text_key" ON "medicine_catalogue_compositions"("text");

CREATE TABLE "medicine_catalogue_composition_substances" (
  "composition_id" INTEGER NOT NULL,
  "position" SMALLINT NOT NULL,
  "substance_id" INTEGER NOT NULL,
  "strength" TEXT,
  CONSTRAINT "medicine_catalogue_composition_substances_pkey" PRIMARY KEY ("composition_id","position"),
  CONSTRAINT "medicine_catalogue_composition_substances_composition_fkey" FOREIGN KEY ("composition_id") REFERENCES "medicine_catalogue_compositions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "medicine_catalogue_composition_substances_substance_fkey" FOREIGN KEY ("substance_id") REFERENCES "medicine_catalogue_substances"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "medicine_catalogue_composition_substances_substance_id_idx" ON "medicine_catalogue_composition_substances"("substance_id");

CREATE TABLE "medicine_catalogue" (
  "id" SERIAL NOT NULL,
  "source" TEXT NOT NULL,
  "source_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "company_id" INTEGER,
  "composition_id" INTEGER,
  "pack_id" INTEGER,
  "form" TEXT NOT NULL,
  "dosage_form" TEXT,
  "pack_quantity" INTEGER,
  "topical" BOOLEAN NOT NULL DEFAULT false,
  "discontinued" BOOLEAN NOT NULL DEFAULT false,
  "imported_at" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  CONSTRAINT "medicine_catalogue_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "medicine_catalogue_form_check" CHECK ("form" IN ('TABLET','CAPSULE','SYRUP','INJECTION','OINTMENT','OTHER')),
  CONSTRAINT "medicine_catalogue_pack_quantity_check" CHECK ("pack_quantity" IS NULL OR ("pack_quantity" >= 1 AND "pack_quantity" <= 1000)),
  CONSTRAINT "medicine_catalogue_company_fkey" FOREIGN KEY ("company_id") REFERENCES "medicine_catalogue_companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "medicine_catalogue_composition_fkey" FOREIGN KEY ("composition_id") REFERENCES "medicine_catalogue_compositions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "medicine_catalogue_pack_fkey" FOREIGN KEY ("pack_id") REFERENCES "medicine_catalogue_packs"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "medicine_catalogue_source_source_id_key" ON "medicine_catalogue"("source","source_id");
CREATE INDEX "medicine_catalogue_composition_id_idx" ON "medicine_catalogue"("composition_id");
-- brand search ignores case, spaces and hyphens: "dolo 650" = "Dolo-650". Expression index, no stored copy.
CREATE INDEX "medicine_catalogue_name_key_trgm_idx" ON "medicine_catalogue"
  USING gin ((regexp_replace(lower("name"), '[^a-z0-9]+', '', 'g')) public.gin_trgm_ops);

-- Read-only for the app. Only the import command, inside its own transaction, may write.
CREATE OR REPLACE FUNCTION medicine_catalogue_guard() RETURNS trigger AS $$
BEGIN
  IF coalesce(current_setting('ksms.catalogue_import', true), '') <> 'on' THEN
    RAISE EXCEPTION 'medicine catalogue is read-only; use the catalogue:import command'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER medicine_catalogue_companies_guard BEFORE INSERT OR UPDATE OR DELETE ON "medicine_catalogue_companies" FOR EACH ROW EXECUTE FUNCTION medicine_catalogue_guard();
CREATE TRIGGER medicine_catalogue_packs_guard BEFORE INSERT OR UPDATE OR DELETE ON "medicine_catalogue_packs" FOR EACH ROW EXECUTE FUNCTION medicine_catalogue_guard();
CREATE TRIGGER medicine_catalogue_substances_guard BEFORE INSERT OR UPDATE OR DELETE ON "medicine_catalogue_substances" FOR EACH ROW EXECUTE FUNCTION medicine_catalogue_guard();
CREATE TRIGGER medicine_catalogue_compositions_guard BEFORE INSERT OR UPDATE OR DELETE ON "medicine_catalogue_compositions" FOR EACH ROW EXECUTE FUNCTION medicine_catalogue_guard();
CREATE TRIGGER medicine_catalogue_composition_substances_guard BEFORE INSERT OR UPDATE OR DELETE ON "medicine_catalogue_composition_substances" FOR EACH ROW EXECUTE FUNCTION medicine_catalogue_guard();
CREATE TRIGGER medicine_catalogue_rows_guard BEFORE INSERT OR UPDATE OR DELETE ON "medicine_catalogue" FOR EACH ROW EXECUTE FUNCTION medicine_catalogue_guard();
CREATE TRIGGER medicine_catalogue_truncate_guard BEFORE TRUNCATE ON "medicine_catalogue" FOR EACH STATEMENT EXECUTE FUNCTION medicine_catalogue_guard();
