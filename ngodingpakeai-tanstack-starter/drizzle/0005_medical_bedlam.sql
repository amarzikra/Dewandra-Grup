CREATE TABLE "inventory_store_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"inventory_store_id" uuid NOT NULL,
	"inventory_store_code" varchar(20) NOT NULL,
	"inventory_store_name" varchar(160) NOT NULL,
	"synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory_product_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"inventory_product_id" uuid NOT NULL,
	"inventory_store_id" uuid NOT NULL,
	"inventory_sku" varchar(60) NOT NULL,
	"inventory_name" varchar(160) NOT NULL,
	"inventory_unit" varchar(20) NOT NULL,
	"conversion_factor" numeric(14, 4) NOT NULL,
	"available_stock" numeric(14, 2) DEFAULT '0' NOT NULL,
	"available_min_stock" numeric(14, 2) DEFAULT '0' NOT NULL,
	"stock_synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "inventory_store_links" ADD CONSTRAINT "inventory_store_links_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_product_links" ADD CONSTRAINT "inventory_product_links_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_store_links_store_idx" ON "inventory_store_links" USING btree ("store_id");--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_store_links_inventory_idx" ON "inventory_store_links" USING btree ("inventory_store_id");--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_product_links_product_idx" ON "inventory_product_links" USING btree ("product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_product_links_inventory_idx" ON "inventory_product_links" USING btree ("inventory_product_id");