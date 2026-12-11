-- Food counter (Food F1): menu items, sold-out switch, plate/single units and the order/kitchen permissions.

ALTER TABLE "products"
  ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'STOCK',
  ADD COLUMN "is_veg" BOOLEAN,
  ADD COLUMN "is_available" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "products"
  ADD CONSTRAINT "products_kind_check" CHECK ("kind" IN ('STOCK','MENU_ITEM')),
  ADD CONSTRAINT "products_is_veg_check" CHECK ("is_veg" IS NULL OR "kind" = 'MENU_ITEM');

-- Extra units for plated food (global).
INSERT INTO "units_of_measurement" ("id", "code", "name", "dimension", "is_packaging", "standard_factor") VALUES
  (gen_random_uuid(), 'PLATE',  'Plate',  'COUNT', true, NULL),
  (gen_random_uuid(), 'SINGLE', 'Single', 'COUNT', true, NULL)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "permissions" ("id", "key", "module", "description") VALUES
  (gen_random_uuid(), 'order.read',     'food', 'See orders'),
  (gen_random_uuid(), 'order.accept',   'food', 'Accept a pay-at-counter order (sends it to the kitchen)'),
  (gen_random_uuid(), 'order.cancel',   'food', 'Cancel an order'),
  (gen_random_uuid(), 'order.collect',  'food', 'Take payment for an order and create its bill'),
  (gen_random_uuid(), 'kot.read',       'food', 'See the kitchen list'),
  (gen_random_uuid(), 'kot.update',     'food', 'Mark an order Preparing or Ready'),
  (gen_random_uuid(), 'table.manage',   'food', 'Add tables, print QR codes, make a new QR')
ON CONFLICT ("key") DO NOTHING;
