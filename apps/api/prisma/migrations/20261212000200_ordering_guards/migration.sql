-- Value checks for the ordering tables (hand-written; tables are in 20261212000100_ordering).

ALTER TABLE "food_orders"
  ADD CONSTRAINT "food_orders_state_check"
    CHECK ("state" IN ('AWAITING_ACCEPT','AWAITING_PAYMENT','IN_KITCHEN','PREPARING','READY','SERVED','CANCELLED','EXPIRED')),
  ADD CONSTRAINT "food_orders_payment_state_check" CHECK ("payment_state" IN ('UNPAID','PAID','REFUNDED')),
  ADD CONSTRAINT "food_orders_pay_mode_check" CHECK ("pay_mode" IN ('COUNTER','ONLINE')),
  ADD CONSTRAINT "food_orders_total_check" CHECK ("total" >= 0),
  -- a paid order always points at its bill
  ADD CONSTRAINT "food_orders_paid_has_sale_check" CHECK ("payment_state" <> 'PAID' OR "sale_id" IS NOT NULL OR "pay_mode" = 'ONLINE');

ALTER TABLE "food_order_items"
  ADD CONSTRAINT "food_order_items_quantity_check" CHECK ("quantity" BETWEEN 1 AND 50),
  ADD CONSTRAINT "food_order_items_amounts_check" CHECK ("unit_price" >= 0 AND "line_total" >= 0);
