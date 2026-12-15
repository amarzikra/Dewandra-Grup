import { resolve } from "node:path";
import ExcelJS from "exceljs";
import { Pool } from "pg";
import { loadEnvironment, root } from "./lib.mjs";

function argument(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1]
    ? process.argv[index + 1]
    : fallback;
}

const STORES = {
  pupuk: {
    storeName: "Rezeki Tani",
    skuPrefix: "PUP",
    listColumns: { sku: 9, name: 2, unit: 3, price: 4, retailUnit: 5, retailPrice: 6 },
    syncUnit: true,
    syncRetail: true,
  },
  atk: {
    storeName: "Dewi Foto Copy",
    skuPrefix: "ATK",
    listColumns: { sku: 19, name: 12, unit: 13, price: 14, retailUnit: 15, retailPrice: 16 },
    syncUnit: false,
    syncRetail: false,
  },
};
const storeKey = argument("store", "pupuk");
const config = STORES[storeKey];
if (!config) throw new Error(`Toko '${storeKey}' tidak dikenal. Gunakan pupuk atau atk.`);

function cellText(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "object" && "text" in value)
    return String(value.text ?? "").trim();
  if (typeof value === "object" && "richText" in value)
    return value.richText.map((part) => part.text).join("").trim();
  return String(value).trim();
}

function cellPrice(value) {
  const raw = cellText(value).replace(/\./g, "").replace(",", ".");
  const number = Number(raw);
  return Number.isFinite(number) && number > 0 ? number : null;
}

await loadEnvironment();
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL belum diatur. Jalankan npm run setup.");

const apply = process.argv.includes("--apply");
const excelPath = resolve(root, "..", argument("excel", "update_barang_toko.xlsx"));
const workbook = new ExcelJS.Workbook();
await workbook.xlsx.readFile(excelPath);

const fromStoreSheet = new Map();
const storeSheet = workbook.getWorksheet("Semua Barang");
if (!storeSheet) throw new Error("Sheet 'Semua Barang' tidak ditemukan.");
for (let row = 2; row <= storeSheet.rowCount; row += 1) {
  if (cellText(storeSheet.getCell(row, 1).value) !== config.storeName) continue;
  const sku = cellText(storeSheet.getCell(row, 2).value);
  if (!sku.startsWith(config.skuPrefix + "-")) continue;
  fromStoreSheet.set(sku, {
    name: cellText(storeSheet.getCell(row, 4).value),
    unit: cellText(storeSheet.getCell(row, 5).value),
  });
}

const fromListSheet = new Map();
const listSheet = workbook.getWorksheet("Daftar Barang");
if (!listSheet) throw new Error("Sheet 'Daftar Barang' tidak ditemukan.");
for (let row = 3; row <= listSheet.rowCount; row += 1) {
  const { sku: skuColumn, name: nameColumn, unit: unitColumn, price: priceColumn, retailUnit: retailUnitColumn, retailPrice: retailPriceColumn } = config.listColumns;
  const sku = cellText(listSheet.getCell(row, skuColumn).value);
  if (!sku.startsWith(config.skuPrefix + "-")) continue;
  fromListSheet.set(sku, {
    name: cellText(listSheet.getCell(row, nameColumn).value),
    unit: cellText(listSheet.getCell(row, unitColumn).value),
    price: cellPrice(listSheet.getCell(row, priceColumn).value),
    retailUnit: cellText(listSheet.getCell(row, retailUnitColumn).value),
    retailPrice: cellPrice(listSheet.getCell(row, retailPriceColumn).value),
  });
}

const pool = new Pool({ connectionString: url, max: 1 });
try {
  const { rows: products } = await pool.query(
    "SELECT p.id, p.sku, p.name, p.unit, p.sell_price, p.price_is_manual, p.retail_unit, p.retail_price, p.retail_price_is_manual FROM products p JOIN stores s ON s.id = p.store_id WHERE s.slug = $1 ORDER BY p.sku",
    [storeKey],
  );
  const changes = [];
  for (const product of products) {
    const storeItem = fromStoreSheet.get(product.sku);
    const listItem = fromListSheet.get(product.sku);
    if (!storeItem) continue;
    const name = listItem?.name || storeItem.name;
    const hasRetail = Boolean(
      config.syncRetail && listItem?.retailUnit && listItem.retailPrice !== null,
    );
    const unit = config.syncUnit
      ? hasRetail
        ? listItem.unit || "karung"
        : storeItem.unit
      : product.unit;
    const retailUnit = config.syncRetail
      ? hasRetail
        ? listItem.retailUnit
        : null
      : product.retail_unit;
    const retailPrice = config.syncRetail
      ? hasRetail
        ? listItem.retailPrice.toFixed(2)
        : null
      : product.retail_price;
    const hasMainPrice = listItem?.price !== null && listItem?.price !== undefined;
    const sellPrice = hasMainPrice
      ? listItem.price.toFixed(2)
      : product.sell_price;
    const priceIsManual =
      config.syncRetail && hasRetail
        ? !hasMainPrice
        : hasMainPrice && Number(sellPrice) > 0
          ? false
          : Boolean(product.price_is_manual);
    const retailPriceIsManual = config.syncRetail
      ? false
      : Boolean(product.retail_price_is_manual);
    if (
      name === product.name &&
      unit === product.unit &&
      Number(sellPrice) === Number(product.sell_price) &&
      priceIsManual === Boolean(product.price_is_manual) &&
      retailUnit === product.retail_unit &&
      (retailPrice === null
        ? product.retail_price === null
        : Number(retailPrice) === Number(product.retail_price)) &&
      retailPriceIsManual === Boolean(product.retail_price_is_manual)
    )
      continue;
    changes.push({
      id: product.id,
      sku: product.sku,
      name: product.name,
      before: {
        name: product.name,
        unit: product.unit,
        sellPrice: Number(product.sell_price),
        priceIsManual: Boolean(product.price_is_manual),
        retailUnit: product.retail_unit,
        retailPrice:
          product.retail_price === null ? null : Number(product.retail_price),
        retailPriceIsManual: Boolean(product.retail_price_is_manual),
      },
      after: {
        name,
        unit,
        sellPrice: Number(sellPrice),
        priceIsManual,
        retailUnit,
        retailPrice: retailPrice === null ? null : Number(retailPrice),
        retailPriceIsManual,
      },
    });
  }

  console.log(`MODE: ${apply ? "APPLY" : "DRY RUN"}`);
  console.log(
    `Toko: ${config.storeName} | Excel: Semua Barang ${fromStoreSheet.size} SKU, Daftar Barang ${fromListSheet.size} SKU | DB: ${products.length}`,
  );
  console.log(`Perubahan: ${changes.length} produk`);
  console.log(
    "Nama diubah:",
    changes
      .filter((change) => change.before.name !== change.after.name)
      .map((change) => `${change.sku} ${change.before.name} -> ${change.after.name}`)
      .join(" | ") || "-",
  );
  console.log(
    "Harga diubah:",
    changes
      .filter((change) => change.before.sellPrice !== change.after.sellPrice)
      .map(
        (change) =>
          `${change.sku} ${change.before.sellPrice} -> ${change.after.sellPrice}${change.before.priceIsManual !== change.after.priceIsManual ? ` (manual: ${change.before.priceIsManual} -> ${change.after.priceIsManual})` : ""}`,
      )
      .join(" | ") || "-",
  );
  console.log(
    "Satuan diubah:",
    changes
      .filter((change) => change.before.unit !== change.after.unit)
      .map((change) => `${change.sku} ${change.before.unit} -> ${change.after.unit}`)
      .join(" | ") || "-",
  );
  console.log(
    "Satuan eceran:",
    changes
      .filter((change) => change.after.retailUnit)
      .map(
        (change) =>
          `${change.sku} ${change.after.retailPrice} / ${change.after.retailUnit}${change.after.priceIsManual ? " (harga utama manual)" : ""}`,
      )
      .join(" | ") || "-",
  );

  if (!apply) {
    console.log("Jalankan dengan --apply untuk menyimpan perubahan.");
  } else {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const change of changes) {
        await client.query(
          `UPDATE products SET name = $1, unit = $2, sell_price = $3,
             price_is_manual = $4, retail_unit = $5, retail_price = $6,
             retail_price_is_manual = $7, updated_at = now() WHERE id = $8`,
          [
            change.after.name,
            change.after.unit,
            change.after.sellPrice.toFixed(2),
            change.after.priceIsManual,
            change.after.retailUnit,
            change.after.retailPrice?.toFixed(2) ?? null,
            change.after.retailPriceIsManual,
            change.id,
          ],
        );
      }
      await client.query("COMMIT");
      console.log("Perubahan tersimpan.");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
} finally {
  await pool.end();
}
