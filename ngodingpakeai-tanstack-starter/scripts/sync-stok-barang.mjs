import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { resolve } from "node:path";
import { Pool } from "pg";
import { loadEnvironment } from "./lib.mjs";
import { normalizeProductName } from "../src/lib/product-import.ts";

const STORE_SLUG = "pupuk";
const STOCK_STORE_CODE = "PPK";
const DEFAULT_STOCK_ENV =
  "C:/Users/user/OneDrive/Documents/stok_barang/.env.local";

function argument(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1]
    ? process.argv[index + 1]
    : fallback;
}

function money(value) {
  return Number(value ?? 0).toFixed(2);
}

function qty(value) {
  return Number(value ?? 0).toFixed(2);
}

await loadEnvironment();
const mainUrl = process.env.DATABASE_URL;
if (!mainUrl) throw new Error("DATABASE_URL belum diatur. Jalankan npm run setup.");

const stockEnvPath = resolve(
  process.env.STOK_ENV_FILE ?? argument("stock-env", DEFAULT_STOCK_ENV),
);
const stockEnv = parseEnv(readFileSync(stockEnvPath, "utf8"));
const stockUrl = stockEnv.DATABASE_URL;
if (!stockUrl)
  throw new Error(`DATABASE_URL stok tidak ditemukan di ${stockEnvPath}.`);

const apply = process.argv.includes("--apply");
const main = new Pool({ connectionString: mainUrl, max: 1 });
const stock = new Pool({ connectionString: stockUrl, max: 1 });

try {
  const { rows: mainStoreRows } = await main.query(
    "SELECT id FROM stores WHERE slug = $1 LIMIT 1",
    [STORE_SLUG],
  );
  const mainStore = mainStoreRows[0];
  if (!mainStore) throw new Error(`Toko ${STORE_SLUG} tidak ditemukan.`);

  const { rows: stockStoreRows } = await stock.query(
    "SELECT id, name FROM stores WHERE code = $1 LIMIT 1",
    [STOCK_STORE_CODE],
  );
  const stockStore = stockStoreRows[0];
  if (!stockStore)
    throw new Error(`Toko stok ${STOCK_STORE_CODE} tidak ditemukan.`);

  const { rows: mainProducts } = await main.query(
    `SELECT p.id, p.sku, p.name, p.unit, p.buy_price, p.sell_price,
            p.stock_min, p.is_active
     FROM products p
     WHERE p.store_id = $1
     ORDER BY p.sku`,
    [mainStore.id],
  );
  const { rows: stockProducts } = await stock.query(
    `SELECT id, sku, name, unit, purchase_price, selling_price, min_stock,
            current_stock, is_active
     FROM products WHERE store_id = $1`,
    [stockStore.id],
  );
  const { rows: existingLinks } = await main.query(
    `SELECT l.id, l.product_id, l.inventory_product_id
     FROM inventory_product_links l
     JOIN products p ON p.id = l.product_id
     WHERE p.store_id = $1`,
    [mainStore.id],
  );

  const stockBySku = new Map();
  const stockByName = new Map();
  for (const product of stockProducts) {
    if (product.sku) stockBySku.set(product.sku, product);
    stockByName.set(normalizeProductName(product.name), product);
  }
  const linkByProduct = new Map(
    existingLinks.map((link) => [link.product_id, link]),
  );

  const creates = [];
  const updates = [];
  const linkCreates = [];
  const linkUpdates = [];
  const matchedStockIds = new Set();
  const conflicts = [];

  for (const product of mainProducts) {
    const current =
      (product.sku ? stockBySku.get(product.sku) : null) ??
      stockByName.get(normalizeProductName(product.name)) ??
      null;

    if (current) {
      matchedStockIds.add(current.id);
      const changes = {};
      if (current.name !== product.name) changes.name = product.name;
      if (current.unit !== product.unit) changes.unit = product.unit;
      if (money(current.selling_price) !== money(product.sell_price))
        changes.selling_price = money(product.sell_price);
      if (!current.is_active) changes.is_active = true;
      if (Object.keys(changes).length > 0)
        updates.push({ id: current.id, name: product.name, changes });

      const link = linkByProduct.get(product.id);
      const linkValues = {
        productId: product.id,
        inventoryProductId: current.id,
        inventoryStoreId: stockStore.id,
        inventorySku: product.sku,
        inventoryName: product.name,
        inventoryUnit: product.unit,
        conversionFactor: "1.0000",
        availableStock: qty(current.current_stock),
        availableMinStock: qty(current.min_stock),
      };
      if (link) {
        if (link.inventory_product_id !== current.id)
          conflicts.push(
            `${product.sku} ${product.name}: tautan lama menunjuk barang stok lain.`,
          );
        else linkUpdates.push({ id: link.id, ...linkValues });
      } else {
        linkCreates.push(linkValues);
      }
    } else {
      creates.push({
        storeId: stockStore.id,
        name: product.name,
        sku: product.sku,
        unit: product.unit,
        purchasePrice: "0.00",
        sellingPrice: money(product.sell_price),
        minStock: "0.00",
        link: {
          productId: product.id,
          inventoryStoreId: stockStore.id,
          inventorySku: product.sku,
          inventoryName: product.name,
          inventoryUnit: product.unit,
          conversionFactor: "1.0000",
          availableStock: "0.00",
          availableMinStock: money(product.stock_min),
        },
      });
    }
  }

  const unmatchedStock = stockProducts.filter(
    (product) => !matchedStockIds.has(product.id),
  );

  console.log(`MODE: ${apply ? "APPLY" : "DRY RUN"}`);
  console.log(
    `Produk pupuk utama: ${mainProducts.length} | produk stok ${STOCK_STORE_CODE}: ${stockProducts.length}`,
  );
  console.log(
    `Buat di stok: ${creates.length} | perbarui di stok: ${updates.length} | tautan baru: ${linkCreates.length} | tautan diperbarui: ${linkUpdates.length}`,
  );
  if (unmatchedStock.length)
    console.log(
      "Produk stok tanpa pasangan:",
      unmatchedStock.map((product) => `${product.sku} ${product.name}`).join(" | "),
    );
  if (conflicts.length) {
    console.log("Konflik tautan:");
    for (const message of conflicts) console.log("- " + message);
  }
  const sample = updates.slice(0, 8).map(
    (item) =>
      `${item.name}: ${Object.entries(item.changes)
        .map(([key, value]) => `${key}=${value}`)
        .join(", ")}`,
  );
  if (sample.length) console.log("Contoh update:", sample.join(" | "));

  if (!apply) {
    console.log("Jalankan dengan --apply untuk menyimpan perubahan.");
  } else {
    const now = new Date();
    const stockClient = await stock.connect();
    const createdIds = new Map();
    try {
      await stockClient.query("BEGIN");
      for (const item of creates) {
        const { rows } = await stockClient.query(
          `INSERT INTO products
            (store_id, name, sku, unit, purchase_price, selling_price,
             min_stock, current_stock, is_active)
           VALUES ($1,$2,$3,$4,$5,$6,$7,0,true)
           RETURNING id`,
          [
            item.storeId,
            item.name,
            item.sku,
            item.unit,
            item.purchasePrice,
            item.sellingPrice,
            item.minStock,
          ],
        );
        createdIds.set(item.sku, rows[0].id);
      }
      for (const item of updates) {
        const columns = Object.keys(item.changes);
        const values = columns.map((column) => item.changes[column]);
        const assignments = columns
          .map((column, index) => `${column} = $${index + 1}`)
          .join(", ");
        await stockClient.query(
          `UPDATE products SET ${assignments}, updated_at = now() WHERE id = $${columns.length + 1}`,
          [...values, item.id],
        );
      }
      await stockClient.query("COMMIT");
    } catch (error) {
      await stockClient.query("ROLLBACK");
      throw error;
    } finally {
      stockClient.release();
    }

    for (const item of creates) {
      item.link.inventoryProductId = createdIds.get(item.sku);
      linkCreates.push(item.link);
    }

    const mainClient = await main.connect();
    try {
      await mainClient.query("BEGIN");
      for (const link of linkCreates) {
        await mainClient.query(
          `INSERT INTO inventory_product_links
            (product_id, inventory_product_id, inventory_store_id,
             inventory_sku, inventory_name, inventory_unit,
             conversion_factor, available_stock, available_min_stock,
             stock_synced_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [
            link.productId,
            link.inventoryProductId,
            link.inventoryStoreId,
            link.inventorySku,
            link.inventoryName,
            link.inventoryUnit,
            link.conversionFactor,
            link.availableStock,
            link.availableMinStock,
            now,
          ],
        );
      }
      for (const link of linkUpdates) {
        await mainClient.query(
          `UPDATE inventory_product_links
           SET inventory_product_id = $1, inventory_store_id = $2,
               inventory_sku = $3, inventory_name = $4, inventory_unit = $5,
               conversion_factor = $6, available_stock = $7,
               available_min_stock = $8, stock_synced_at = $9,
               updated_at = now()
           WHERE id = $10`,
          [
            link.inventoryProductId,
            link.inventoryStoreId,
            link.inventorySku,
            link.inventoryName,
            link.inventoryUnit,
            link.conversionFactor,
            link.availableStock,
            link.availableMinStock,
            now,
            link.id,
          ],
        );
      }
      await mainClient.query(
        "UPDATE inventory_store_links SET synced_at = $1, updated_at = now() WHERE store_id = $2",
        [now, mainStore.id],
      );
      await mainClient.query("COMMIT");
      console.log(
        `Selesai: ${creates.length} dibuat, ${updates.length} diperbarui, ${linkCreates.length + linkUpdates.length} tautan disinkronkan.`,
      );
    } catch (error) {
      await mainClient.query("ROLLBACK");
      throw error;
    } finally {
      mainClient.release();
    }
  }
} finally {
  await main.end();
  await stock.end();
}
