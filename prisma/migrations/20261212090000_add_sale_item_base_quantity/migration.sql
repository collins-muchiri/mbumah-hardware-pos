-- Store the immutable base-unit quantity for each sale/refund line.
-- Existing rows remain NULL: we do not rewrite historical COGS because the
-- conversion factor at the time of the original sale may not be recoverable.
ALTER TABLE "sale_items" ADD COLUMN "baseQuantity" DECIMAL(65,30);
