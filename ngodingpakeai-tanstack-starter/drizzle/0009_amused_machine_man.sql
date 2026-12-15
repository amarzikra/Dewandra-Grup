ALTER TABLE "products" ALTER COLUMN "stock_current" SET DATA TYPE numeric(14, 3);--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "stock_current" SET DEFAULT '0';--> statement-breakpoint
ALTER TABLE "sale_items" ALTER COLUMN "qty" SET DATA TYPE numeric(14, 3);--> statement-breakpoint
ALTER TABLE "order_items" ALTER COLUMN "qty" SET DATA TYPE numeric(14, 3);--> statement-breakpoint
ALTER TABLE "purchase_items" ALTER COLUMN "qty" SET DATA TYPE numeric(14, 3);--> statement-breakpoint
ALTER TABLE "stock_movements" ALTER COLUMN "qty_change" SET DATA TYPE numeric(14, 3);--> statement-breakpoint
ALTER TABLE "stock_movements" ALTER COLUMN "stock_after" SET DATA TYPE numeric(14, 3);--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "price_is_manual" boolean DEFAULT false NOT NULL;