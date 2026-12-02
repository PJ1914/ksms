-- Cost corrections are history: block UPDATE/DELETE/TRUNCATE (reuses ksms_prevent_modification()).
-- A corrected cost must be positive. Risk: none for existing data; the table is new and empty.
ALTER TABLE "stock_cost_corrections"
  ADD CONSTRAINT "stock_cost_corrections_new_cost_positive" CHECK ("new_average_cost" > 0);
CREATE TRIGGER stock_cost_corrections_append_only
  BEFORE UPDATE OR DELETE ON "stock_cost_corrections"
  FOR EACH ROW EXECUTE FUNCTION ksms_prevent_modification();
CREATE TRIGGER stock_cost_corrections_no_truncate
  BEFORE TRUNCATE ON "stock_cost_corrections"
  FOR EACH STATEMENT EXECUTE FUNCTION ksms_prevent_modification();
