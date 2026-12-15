ALTER TABLE "products" ADD COLUMN "retail_unit" varchar(20);--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "retail_price" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "retail_price_is_manual" boolean DEFAULT false NOT NULL;