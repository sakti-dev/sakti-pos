-- Per-product stock-management intent: the Stok toggle in the product form
-- persists even when stock is per variant and no rows exist yet.
ALTER TABLE products ADD COLUMN stock_managed integer NOT NULL DEFAULT false;--> statement-breakpoint
