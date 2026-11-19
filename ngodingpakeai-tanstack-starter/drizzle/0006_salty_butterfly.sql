ALTER TABLE "orders" ADD COLUMN "inventory_deduction" jsonb;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "inventory_deducted_at" timestamp with time zone;