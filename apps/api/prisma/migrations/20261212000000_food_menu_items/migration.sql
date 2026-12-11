-- Food counters (docs/decisions/ADRs/004-food-shop-type.md): menu items are dishes made to order and are never
-- stock-counted. Raw stock stays a normal STOCK product. Every existing row becomes kind = 'STOCK'.
-- Rollback: drop the three columns, the check constraint and the "ProductKind" type; delete the permissions and the PLATE unit.

CREATE TYPE "ProductKind" AS ENUM ('STOCK', 'MENU_ITEM');

ALTER TABLE "products"
  ADD COLUMN "kind" "ProductKind" NOT NULL DEFAULT 'STOCK',
  ADD COLUMN "is_veg" BOOLEAN,
  ADD COLUMN "is_available" BOOLEAN NOT NULL DEFAULT true;

-- A dish has no batches or expiry (there is no stock to hold them).
ALTER TABLE "products"
  ADD CONSTRAINT "products_menu_item_untracked_check"
    CHECK ("kind" = 'STOCK' OR ("track_batch" = false AND "track_expiry" = false));

-- Option for a dish sold by the plate (a plate holds more than a single piece).
INSERT INTO "units_of_measurement" ("id", "code", "name", "dimension", "is_packaging", "standard_factor") VALUES
  (gen_random_uuid(), 'PLATE', 'Plate', 'COUNT', true, NULL)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "permissions" ("id", "key", "module", "description") VALUES
  (gen_random_uuid(), 'menu.availability', 'food', 'Mark menu items sold out or available again'),
  (gen_random_uuid(), 'order.read', 'food', 'See table orders'),
  (gen_random_uuid(), 'order.accept', 'food', 'Accept a pay-at-counter order and send it to the kitchen'),
  (gen_random_uuid(), 'order.cancel', 'food', 'Cancel a table order'),
  (gen_random_uuid(), 'order.collect', 'food', 'Take payment for a table order and create its bill'),
  (gen_random_uuid(), 'kot.read', 'food', 'See the kitchen order list'),
  (gen_random_uuid(), 'kot.update', 'food', 'Mark kitchen orders as preparing or ready'),
  (gen_random_uuid(), 'table.manage', 'food', 'Add tables, print table QR codes and make new ones')
ON CONFLICT ("key") DO NOTHING;
