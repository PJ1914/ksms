-- Recipes (Food F5): raw stock used by one serving of a menu item.

CREATE TABLE "menu_recipe_lines" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "menu_product_id" UUID NOT NULL,
    "option_unit_id" UUID NOT NULL,
    "raw_product_id" UUID NOT NULL,
    "raw_unit_id" UUID NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "menu_recipe_lines_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "menu_recipe_lines_menu_product_id_option_unit_id_raw_product_id_key" ON "menu_recipe_lines"("menu_product_id", "option_unit_id", "raw_product_id");
CREATE INDEX "menu_recipe_lines_organization_id_menu_product_id_idx" ON "menu_recipe_lines"("organization_id", "menu_product_id");
CREATE INDEX "menu_recipe_lines_raw_product_id_idx" ON "menu_recipe_lines"("raw_product_id");

-- A recipe line must be more than nothing, and the raw item can never be the menu item itself.
ALTER TABLE "menu_recipe_lines"
  ADD CONSTRAINT "menu_recipe_lines_quantity_check" CHECK ("quantity" > 0),
  ADD CONSTRAINT "menu_recipe_lines_not_self_check" CHECK ("raw_product_id" <> "menu_product_id");
