import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import ExcelJS from "exceljs";
import { Pool } from "pg";
import sharp from "sharp";
import { loadEnvironment, root } from "./lib.mjs";

const APPLY = process.argv.includes("--apply");
const EXCEL_STORE = "Gemilang Elektronik";
const STORE_SLUG = "listrik";
const STOK_STORE_CODE = "LSK";
const PHOTO_EXT = /\.(jpe?g|png|webp|avif|image)$/i;
const PHOTO_ALIASES = new Map([
  ["kipas karakter dansana", "kipas karakter doraemon"],
  ["lem tembak dania", "lem tembak jenia"],
  ["speaker dat troli 1506", "speaker dt 1506"],
  ["senter tangan luby", "senter tangan luby l 2673"],
  ["tang multifungsi kupas kabel 9 camel", "tang kupas kabel 9 camel"],
  ["timbangan electronik scale", "timbangan electronik scale berat badan karakter"],
]);

function argument(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1]
    ? process.argv[index + 1]
    : fallback;
}

function cellText(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return String(value).trim();
  if (typeof value === "object") {
    if (value.result !== undefined && value.result !== null)
      return cellText(value.result);
    if (typeof value.text === "string") return value.text.trim();
    if (Array.isArray(value.richText))
      return value.richText.map((part) => part.text).join("").trim();
  }
  return "";
}

function parsePrice(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const text = cellText(value).replace(/[^\d.-]/g, "");
  const parsed = Number(text);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function normalizeName(value) {
  return String(value ?? "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/["'`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function parseEnvValue(text, key) {
  const line = text.split(/\r?\n/).find((candidate) =>
    new RegExp(`^\\s*${key}\\s*=`).test(candidate),
  );
  if (!line) return null;
  let value = line.replace(new RegExp(`^\\s*${key}\\s*=\\s*`), "").trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  )
    value = value.slice(1, -1);
  return value || null;
}

async function readExcel(path) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(path);
  const sheet = workbook.getWorksheet("Semua Barang");
  if (!sheet) throw new Error("Sheet 'Semua Barang' tidak ditemukan.");
  const bySku = new Map();
  for (let row = 2; row <= sheet.rowCount; row += 1) {
    const cells = sheet.getRow(row);
    if (cellText(cells.getCell(1).value) !== EXCEL_STORE) continue;
    const sku = cellText(cells.getCell(2).value);
    if (!sku || bySku.has(sku)) continue;
    bySku.set(sku, {
      row,
      sku,
      name: cellText(cells.getCell(4).value),
      unit: cellText(cells.getCell(5).value) || "pcs",
      price: parsePrice(cells.getCell(6).value),
      retailUnit: cellText(cells.getCell(7).value),
      retailPrice: parsePrice(cells.getCell(8).value),
      photo: cellText(cells.getCell(9).value),
      active: cellText(cells.getCell(13).value) !== "Tidak",
    });
  }
  return bySku;
}

async function readDaftarSheet(path) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(path);
  const sheet = workbook.getWorksheet("Daftar Barang");
  if (!sheet) throw new Error("Sheet 'Daftar Barang' tidak ditemukan.");
  const byName = new Map();
  for (let row = 3; row <= sheet.rowCount; row += 1) {
    const cells = sheet.getRow(row);
    const name = cellText(cells.getCell(22).value);
    if (!name) continue;
    const key = normalizeName(name);
    if (byName.has(key)) continue;
    byName.set(key, {
      row,
      sheet: "Daftar Barang",
      sku: cellText(cells.getCell(29).value),
      name,
      unit: cellText(cells.getCell(23).value) || "pcs",
      price: parsePrice(cells.getCell(24).value),
      retailUnit: cellText(cells.getCell(25).value),
      retailPrice: parsePrice(cells.getCell(26).value),
      photo: cellText(cells.getCell(27).value),
      active: true,
    });
  }
  return byName;
}

async function readPhotos(path) {
  const files = (await readdir(path)).filter((file) => PHOTO_EXT.test(file));
  const byKey = new Map();
  for (const file of files) {
    const key = normalizeName(file.replace(PHOTO_EXT, ""));
    const info = await stat(join(path, file));
    const current = byKey.get(key);
    if (!current || info.mtimeMs > current.mtimeMs)
      byKey.set(key, { file, mtimeMs: info.mtimeMs });
  }
  return { files, byKey };
}

function attachPhotos(products, photos) {
  const used = new Set();
  const unmatched = [];
  for (const product of products) {
    const targetKey = PHOTO_ALIASES.get(normalizeName(product.name)) ?? normalizeName(product.name);
    const photo = photos.byKey.get(targetKey);
    if (!photo || used.has(photo.file)) {
      unmatched.push({ sku: product.sku, name: product.name });
      continue;
    }
    used.add(photo.file);
    product.photoFile = photo.file;
  }
  return unmatched;
}

const excelPath = resolve(root, "..", argument("excel", "update_barang_toko.xlsx"));
const photoDir = resolve(root, "..", argument("photos", "foto elektronik"));
const stokRoot = resolve(
  argument(
    "stok-root",
    process.env.STOK_ROOT || "C:\\Users\\user\\OneDrive\\Documents\\stok_barang",
  ),
);

await loadEnvironment();
const dewandraUrl = process.env.DATABASE_URL;
if (!dewandraUrl) throw new Error("DATABASE_URL Dewandra Grup belum diatur.");
let stokEnv = "";
for (const name of [".env.local", ".env"]) {
  try {
    stokEnv = await readFile(join(stokRoot, name), "utf8");
    break;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}
const stokUrl = parseEnvValue(stokEnv, "DATABASE_URL");
if (!stokUrl) throw new Error(`DATABASE_URL stok tidak ditemukan di ${stokRoot}.`);

const excel = await readExcel(excelPath);
const daftar = await readDaftarSheet(excelPath);
const merged = new Map();
for (const product of excel.values())
  merged.set(normalizeName(product.name), product);
for (const [key, product] of daftar)
  if (!merged.has(key)) merged.set(key, product);
const photos = await readPhotos(photoDir);
const dewandraPool = new Pool({ connectionString: dewandraUrl, max: 1 });
const stokPool = new Pool({ connectionString: stokUrl, max: 1 });

try {
  const storeResult = await dewandraPool.query(
    "SELECT id, name, slug FROM stores WHERE slug = $1 LIMIT 1",
    [STORE_SLUG],
  );
  const store = storeResult.rows[0];
  if (!store) throw new Error(`Toko dengan slug ${STORE_SLUG} tidak ditemukan.`);

  const stokStoreResult = await stokPool.query(
    "SELECT id, name, code FROM stores WHERE code = $1 LIMIT 1",
    [STOK_STORE_CODE],
  );
  const stokStore = stokStoreResult.rows[0];
  if (!stokStore)
    throw new Error(`Toko stok dengan kode ${STOK_STORE_CODE} tidak ditemukan.`);

  const dewandraRows = await dewandraPool.query(
    `SELECT id, sku, name, unit, sell_price, image_url, is_active,
            retail_unit, retail_price, price_is_manual
     FROM products WHERE store_id = $1`,
    [store.id],
  );
  const stokRows = await stokPool.query(
    `SELECT id, sku, name, unit, selling_price, current_stock, min_stock, image_url
     FROM products WHERE store_id = $1`,
    [stokStore.id],
  );
  const dewandraBySku = new Map(dewandraRows.rows.map((row) => [row.sku, row]));
  const dewandraByName = new Map();
  for (const row of dewandraRows.rows) {
    const key = normalizeName(row.name);
    if (!dewandraByName.has(key)) dewandraByName.set(key, row);
  }
  const stokBySku = new Map(stokRows.rows.map((row) => [row.sku, row]));
  const numericSkus = [
    ...dewandraRows.rows.map((row) => row.sku),
    ...excel.keys(),
    ...[...daftar.values()].map((product) => product.sku),
  ].map((sku) => Number(String(sku).replace(/\D/g, "")) || 0);
  let skuCounter = Math.max(0, ...numericSkus);
  function nextSku() {
    let candidate;
    do {
      skuCounter += 1;
      candidate = `LSK-${String(skuCounter).padStart(3, "0")}`;
    } while (dewandraBySku.has(candidate) || stokBySku.has(candidate));
    return candidate;
  }

  const missing = [];
  const changes = [];
  for (const product of merged.values()) {
    if (
      product.sku &&
      dewandraBySku.has(product.sku) &&
      normalizeName(dewandraBySku.get(product.sku).name) !== normalizeName(product.name)
    ) {
      product.sourceSku = product.sku;
      product.sku = null;
    }
    if (!product.sku) product.sku = nextSku();
    const existing =
      dewandraBySku.get(product.sku) ?? dewandraByName.get(normalizeName(product.name));
    if (!existing) {
      missing.push(product);
      continue;
    }
    const diffs = [];
    if (existing.name !== product.name)
      diffs.push({ field: "name", before: existing.name, after: product.name });
    if (existing.unit !== product.unit)
      diffs.push({ field: "unit", before: existing.unit, after: product.unit });
    if (product.price > 0 && Number(existing.sell_price) !== product.price)
      diffs.push({
        field: "sellPrice",
        before: Number(existing.sell_price),
        after: product.price,
      });
    if (existing.is_active !== product.active)
      diffs.push({ field: "isActive", before: existing.is_active, after: product.active });
    if (diffs.length) changes.push({ ...product, id: existing.id, diffs });
  }

  const unmatched = attachPhotos(missing, photos);

  const summary = {
    generatedAt: new Date().toISOString(),
    apply: APPLY,
    excelPath,
    photoDir,
    store,
    stokStore,
    counts: {
      excel: merged.size,
      daftar: daftar.size,
      dewandra: dewandraRows.rowCount,
      stok: stokRows.rowCount,
      missing: missing.length,
      changes: changes.length,
      photos: photos.files.length,
      unmatched: unmatched.length,
    },
    missing: missing.map((p) => ({
      sku: p.sku,
      sourceSku: p.sourceSku ?? null,
      sheet: p.sheet ?? "Semua Barang",
      name: p.name,
      unit: p.unit,
      price: p.price,
      retailUnit: p.retailUnit,
      retailPrice: p.retailPrice,
      photo: p.photoFile ?? null,
      row: p.row,
    })),
    changes,
    unmatched,
    errors: [],
  };

  console.log(`MODE: ${APPLY ? "APPLY" : "DRY RUN"}`);
  console.log(
    `Excel ${merged.size} nama (Semua Barang ${excel.size}, Daftar Barang ${daftar.size}) | DB katalog ${dewandraRows.rowCount} | DB stok ${stokRows.rowCount}`,
  );
  console.log(
    `Tambah ${missing.length} | ubah ${changes.length} | tanpa foto ${unmatched.length}`,
  );
  if (unmatched.length)
    console.log(
      "Tanpa foto:",
      unmatched.map((p) => `${p.sku} ${p.name}`).join(" | "),
    );

  await mkdir(join(root, "backups"), { recursive: true });
  if (!APPLY) {
    await writeFile(
      join(root, "backups", "electronics-update-preview.json"),
      `${JSON.stringify(summary, null, 2)}\n`,
    );
    console.log("Jalankan dengan --apply untuk menyimpan perubahan.");
  } else {
    const outputDir = resolve(root, "public/products");
    const stokOutputDir = resolve(stokRoot, "public/products");
    await mkdir(outputDir, { recursive: true });
    await mkdir(stokOutputDir, { recursive: true });
    for (const product of missing) {
      if (!product.photoFile) continue;
      try {
        const input = await readFile(join(photoDir, product.photoFile));
        const output = await sharp(input)
          .rotate()
          .resize(600, 600, { fit: "cover", position: "attention" })
          .webp({ quality: 82 })
          .toBuffer();
        const fileName = `${product.sku}.webp`;
        await writeFile(join(outputDir, fileName), output);
        await writeFile(join(stokOutputDir, fileName), output);
        product.imageUrl = `/products/${fileName}`;
      } catch (error) {
        summary.errors.push({
          sku: product.sku,
          stage: "image",
          message: error.message,
        });
        product.imageUrl = null;
      }
    }

    const stokByProductSku = new Map();
    await stokPool.query("BEGIN");
    try {
      for (const product of missing) {
        const sku = product.sku;
        const imageUrl = product.imageUrl ?? null;
        const result = await stokPool.query(
          `INSERT INTO products
             (store_id, sku, name, category, unit, price, purchase_price,
              selling_price, min_stock, current_stock, image_url, is_active)
           VALUES ($1, $2, $3, 'Elektronik', $4, 0, 0, $5, 0, 0, $6, $7)
           RETURNING id, sku, name, unit, current_stock, min_stock`,
          [
            stokStore.id,
            sku,
            product.name,
            product.unit,
            product.price,
            imageUrl,
            product.active,
          ],
        );
        stokByProductSku.set(sku, result.rows[0]);
      }
      for (const change of changes) {
        const stokRow = stokBySku.get(change.sku);
        if (!stokRow) continue;
        if (stokRow.name === change.name) continue;
        await stokPool.query(
          "UPDATE products SET name = $1, updated_at = now() WHERE id = $2",
          [change.name, stokRow.id],
        );
      }
      await stokPool.query("COMMIT");
    } catch (error) {
      await stokPool.query("ROLLBACK");
      throw error;
    }

    await dewandraPool.query("BEGIN");
    try {
      for (const product of missing) {
        const sku = product.sku;
        const result = await dewandraPool.query(
          `INSERT INTO products
             (store_id, sku, name, unit, sell_price, buy_price,
              stock_current, stock_min, image_url, retail_unit, retail_price,
              is_active, price_is_manual)
           VALUES ($1, $2, $3, $4, $5, 0, 0, 0, $6, $7, $8, $9, false)
           RETURNING id, sku, name`,
          [
            store.id,
            sku,
            product.name,
            product.unit,
            product.price.toFixed(2),
            product.imageUrl ?? null,
            product.retailPrice > 0 ? product.retailUnit : null,
            product.retailPrice > 0 ? product.retailPrice.toFixed(2) : null,
            product.active,
          ],
        );
        const dewandraRow = result.rows[0];
        const stokRow = stokByProductSku.get(sku);
        if (!stokRow) continue;
        const conflict = await dewandraPool.query(
          "SELECT product_id FROM inventory_product_links WHERE inventory_product_id = $1 LIMIT 1",
          [stokRow.id],
        );
        if (conflict.rowCount > 0) {
          summary.errors.push({
            sku,
            stage: "link",
            message: `Stok produk sudah terhubung ke ${conflict.rows[0].product_id}.`,
          });
          continue;
        }
        await dewandraPool.query(
          `INSERT INTO inventory_product_links
             (product_id, inventory_product_id, inventory_store_id,
              inventory_sku, inventory_name, inventory_unit,
              conversion_factor, available_stock, available_min_stock,
              stock_synced_at)
           VALUES ($1, $2, $3, $4, $5, $6, 1, $7, $8, now())
           ON CONFLICT (product_id) DO UPDATE SET
             inventory_product_id = EXCLUDED.inventory_product_id,
             inventory_store_id = EXCLUDED.inventory_store_id,
             inventory_sku = EXCLUDED.inventory_sku,
             inventory_name = EXCLUDED.inventory_name,
             inventory_unit = EXCLUDED.inventory_unit,
             conversion_factor = EXCLUDED.conversion_factor,
             available_stock = EXCLUDED.available_stock,
             available_min_stock = EXCLUDED.available_min_stock,
             stock_synced_at = now(),
             updated_at = now()`,
          [
            dewandraRow.id,
            stokRow.id,
            stokStore.id,
            stokRow.sku,
            stokRow.name,
            stokRow.unit,
            stokRow.current_stock,
            stokRow.min_stock,
          ],
        );
      }
      for (const change of changes) {
        await dewandraPool.query(
          `UPDATE products SET name = $2, unit = $3,
             sell_price = CASE WHEN $4::numeric > 0 THEN $4::numeric ELSE sell_price END,
             is_active = $5, updated_at = now()
           WHERE id = $1`,
          [
            change.id,
            change.name,
            change.unit,
            change.price > 0 ? change.price.toFixed(2) : "0",
            change.active,
          ],
        );
      }
      await dewandraPool.query("COMMIT");
    } catch (error) {
      await dewandraPool.query("ROLLBACK");
      throw error;
    }

    const stamp = new Date()
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\..+/, "");
    const reportPath = join(root, "backups", `electronics-update-${stamp}.json`);
    await writeFile(reportPath, `${JSON.stringify(summary, null, 2)}\n`);
    console.log(`Selesai. Laporan: ${reportPath}`);
  }
} finally {
  await dewandraPool.end();
  await stokPool.end();
}
