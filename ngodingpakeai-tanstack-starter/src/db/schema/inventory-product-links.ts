import {
  numeric,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { products } from "./products";

export const inventoryProductLinks = pgTable(
  "inventory_product_links",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    inventoryProductId: uuid("inventory_product_id").notNull(),
    inventoryStoreId: uuid("inventory_store_id").notNull(),
    inventorySku: varchar("inventory_sku", { length: 60 }).notNull(),
    inventoryName: varchar("inventory_name", { length: 160 }).notNull(),
    inventoryUnit: varchar("inventory_unit", { length: 20 }).notNull(),
    conversionFactor: numeric("conversion_factor", {
      precision: 14,
      scale: 4,
    }).notNull(),
    availableStock: numeric("available_stock", {
      precision: 14,
      scale: 2,
    })
      .default("0")
      .notNull(),
    availableMinStock: numeric("available_min_stock", {
      precision: 14,
      scale: 2,
    })
      .default("0")
      .notNull(),
    stockSyncedAt: timestamp("stock_synced_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("inventory_product_links_product_idx").on(table.productId),
    uniqueIndex("inventory_product_links_inventory_idx").on(
      table.inventoryProductId,
    ),
  ],
);
