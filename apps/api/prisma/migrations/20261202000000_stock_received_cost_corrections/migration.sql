-- AlterEnum
ALTER TYPE "AdjustmentReason" ADD VALUE 'RECEIVED';

-- CreateTable
CREATE TABLE "stock_cost_corrections" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "old_average_cost" DECIMAL(14,4) NOT NULL,
    "new_average_cost" DECIMAL(14,4) NOT NULL,
    "quantity_on_hand" DECIMAL(14,3) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_cost_corrections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stock_cost_corrections_organization_id_branch_id_product_id_idx" ON "stock_cost_corrections"("organization_id", "branch_id", "product_id", "created_at");
