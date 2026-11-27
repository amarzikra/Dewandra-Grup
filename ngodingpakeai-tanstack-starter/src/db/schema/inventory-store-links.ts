import {
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { stores } from "./stores";

export const inventoryStoreLinks = pgTable(
  "inventory_store_links",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    inventoryStoreId: uuid("inventory_store_id").notNull(),
    inventoryStoreCode: varchar("inventory_store_code", {
      length: 20,
    }).notNull(),
    inventoryStoreName: varchar("inventory_store_name", {
      length: 160,
    }).notNull(),
    syncedAt: timestamp("synced_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("inventory_store_links_store_idx").on(table.storeId),
    uniqueIndex("inventory_store_links_inventory_idx").on(
      table.inventoryStoreId,
    ),
  ],
);
