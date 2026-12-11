-- Agri (fertilizer, seeds, pesticides) shop support: additive tables and nullable columns only.
-- Generated from prisma/schema with: prisma migrate diff. Kirana and medical shops are untouched.

-- AlterTable
ALTER TABLE "suppliers" ADD COLUMN     "return_window_days" INTEGER,
ADD COLUMN     "source_certificate_ref" TEXT;

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "dealer_licence_no" TEXT,
ADD COLUMN     "is_dealer" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "village" TEXT;

-- AlterTable
ALTER TABLE "sales" ADD COLUMN     "harvest_due_date" DATE,
ADD COLUMN     "pos_receipt_no" TEXT;

-- AlterTable
ALTER TABLE "sale_items" ADD COLUMN     "composition_snapshot" TEXT;

-- CreateTable
CREATE TABLE "product_agri_details" (
    "product_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "composition" TEXT,
    "formulation" TEXT,
    "manufacturer" TEXT,
    "registration_no" TEXT,
    "toxicity_label" TEXT,
    "crop" TEXT,
    "variety" TEXT,
    "seed_class" TEXT,
    "is_subsidised" BOOLEAN NOT NULL DEFAULT false,
    "pack_size" TEXT,
    "crops_used_for" TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "product_agri_details_pkey" PRIMARY KEY ("product_id")
);

-- CreateTable
CREATE TABLE "crop_kits" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "crop" TEXT,
    "notes" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "crop_kits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crop_kit_items" (
    "id" UUID NOT NULL,
    "kit_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "crop_kit_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pos_stock_checks" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "product_name" TEXT NOT NULL,
    "check_date" DATE NOT NULL,
    "app_quantity" DECIMAL(14,3) NOT NULL,
    "pos_quantity" DECIMAL(14,3) NOT NULL,
    "difference" DECIMAL(14,3) NOT NULL,
    "note" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pos_stock_checks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "product_agri_details_organization_id_kind_idx" ON "product_agri_details"("organization_id", "kind");

-- CreateIndex
CREATE INDEX "product_agri_details_organization_id_composition_idx" ON "product_agri_details"("organization_id", "composition");

-- CreateIndex
CREATE UNIQUE INDEX "crop_kits_organization_id_name_key" ON "crop_kits"("organization_id", "name");

-- CreateIndex
CREATE INDEX "crop_kit_items_kit_id_idx" ON "crop_kit_items"("kit_id");

-- CreateIndex
CREATE INDEX "pos_stock_checks_organization_id_branch_id_check_date_idx" ON "pos_stock_checks"("organization_id", "branch_id", "check_date");

-- AddForeignKey
ALTER TABLE "product_agri_details" ADD CONSTRAINT "product_agri_details_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crop_kit_items" ADD CONSTRAINT "crop_kit_items_kit_id_fkey" FOREIGN KEY ("kit_id") REFERENCES "crop_kits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

