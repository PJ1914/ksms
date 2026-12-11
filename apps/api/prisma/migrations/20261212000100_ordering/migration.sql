-- Food ordering (Food F2): tables, orders and order items.

CREATE TABLE "food_tables" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "food_tables_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "food_orders" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "table_id" UUID NOT NULL,
    "order_date" DATE NOT NULL,
    "order_no" INTEGER NOT NULL,
    "state" TEXT NOT NULL,
    "payment_state" TEXT NOT NULL DEFAULT 'UNPAID',
    "pay_mode" TEXT NOT NULL,
    "status_token_hash" TEXT NOT NULL,
    "customer_name" TEXT,
    "customer_phone" TEXT,
    "total" DECIMAL(14,2) NOT NULL,
    "sale_id" UUID,
    "pay_key" UUID NOT NULL,
    "payment_ref" TEXT,
    "paid_at" TIMESTAMPTZ(3),
    "accepted_by" UUID,
    "accepted_at" TIMESTAMPTZ(3),
    "cancelled_by" UUID,
    "cancelled_at" TIMESTAMPTZ(3),
    "cancel_reason" TEXT,
    "expires_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "food_orders_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "food_order_items" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "unit_label" TEXT,
    "quantity" INTEGER NOT NULL,
    "unit_price" DECIMAL(14,2) NOT NULL,
    "line_total" DECIMAL(14,2) NOT NULL,
    "note" TEXT,

    CONSTRAINT "food_order_items_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "food_tables_token_hash_key" ON "food_tables"("token_hash");
CREATE UNIQUE INDEX "food_tables_branch_id_label_key" ON "food_tables"("branch_id", "label");
CREATE INDEX "food_tables_organization_id_idx" ON "food_tables"("organization_id");
CREATE UNIQUE INDEX "food_orders_status_token_hash_key" ON "food_orders"("status_token_hash");
CREATE UNIQUE INDEX "food_orders_sale_id_key" ON "food_orders"("sale_id");
CREATE UNIQUE INDEX "food_orders_branch_id_order_date_order_no_key" ON "food_orders"("branch_id", "order_date", "order_no");
CREATE INDEX "food_orders_organization_id_branch_id_state_idx" ON "food_orders"("organization_id", "branch_id", "state");
CREATE INDEX "food_orders_organization_id_branch_id_updated_at_idx" ON "food_orders"("organization_id", "branch_id", "updated_at");
CREATE INDEX "food_orders_table_id_created_at_idx" ON "food_orders"("table_id", "created_at");
CREATE INDEX "food_order_items_order_id_idx" ON "food_order_items"("order_id");

ALTER TABLE "food_orders" ADD CONSTRAINT "food_orders_table_id_fkey" FOREIGN KEY ("table_id") REFERENCES "food_tables"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "food_order_items" ADD CONSTRAINT "food_order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "food_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
