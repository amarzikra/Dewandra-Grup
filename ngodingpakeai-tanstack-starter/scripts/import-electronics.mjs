import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import ExcelJS from "exceljs";
import { Pool } from "pg";
import sharp from "sharp";
import { loadEnvironment, root } from "./lib.mjs";

const APPLY = process.argv.includes("--apply");
const FIT = argument("fit", "cover");
const ONLY = argument("only", null);
const PHOTO_EXT = /\.(jpe?g|png|webp|avif|image)$/i;
const SKU_PREFIX = "LSK";
const STOK_STORE_CODE = "LSK";
const PHOTO_ALIASES = new Map([
  ["kipas karakter dansana", "kipas karakter doraemon"],
  ["lem tembak dania", "lem tembak jenia"],
  ["speaker dat troli 1506", "speaker dt 1506"],
  ["senter tangan luby", "senter tangan luby l 2673"],
  ["tang multifungsi kupas kabel 9 camel", "tang kupas kabel 9 camel"],
]);

function argument(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1]
    ? process.argv[index + 1]
    : fallback;
}

if (!["cover", "contain"].includes(FIT))
  throw new Error('--fit harus "cover" atau "contain".');

function normalizeName(value) {
  return String(value ?? "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/["'`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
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
      return value.richText
        .map((part) => part.text)
        .join("")
        .trim();
  }
  return String(value).trim();
}

function parsePrice(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const text = cellText(value);
  if (!text) return 0;
  const cleaned = text.replace(/[^\d.-]/g, "");
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function parseEnvValue(text, key) {
  const pattern = new RegExp(`^\\s*${key}\\s*=`);
  const line = text.split(/\r?\n/).find((candidate) => pattern.test(candidate));
  if (!line) return null;
  let value = line.replace(pattern, "").trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  )
    value = value.slice(1, -1);
  return value || null;
}

async function readExcel() {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(excelPath);
  const sheet = workbook.getWorksheet("Daftar Barang");
  if (!sheet) throw new Error("Sheet 'Daftar Barang' tidak ditemukan.");

  const byKey = new Map();
  const products = [];
  for (let row = 3; row <= sheet.rowCount; row += 1) {
    const name = cellText(sheet.getRow(row).getCell(11).value);
    if (!name) continue;
    const key = normalizeName(name);
    if (byKey.has(key)) continue;
    const price = parsePrice(sheet.getRow(row).getCell(12).value);
    const product = {
      row,
      name,
      key,
      price,
      priceSource: price > 0 ? "daftar" : null,
    };
    byKey.set(key, product);
    products.push(product);
  }

  const rekap = workbook.getWorksheet("Rekap Elektronik");
  const rekapPrices = new Map();
  if (rekap) {
    for (let row = 12; row <= rekap.rowCount; row += 1) {
      const name = cellText(rekap.getRow(row).getCell(2).value);
      const price = parsePrice(rekap.getRow(row).getCell(6).value);
      if (!name || price <= 0) continue;
      const key = normalizeName(name);
      if (!rekapPrices.has(key)) rekapPrices.set(key, price);
    }
  }

  for (const product of products) {
    if (product.price > 0) {
      product.priceSource = "daftar";
      continue;
    }
    const price = rekapPrices.get(product.key);
    if (price > 0) {
      product.price = price;
      product.priceSource = "rekap";
    }
  }

  return { products, rekapPrices };
}

async function readPhotos() {
  const files = (await readdir(photoDir)).filter((file) =>
    PHOTO_EXT.test(file),
  );
  const byKey = new Map();
  for (const file of files) {
    const base = file.replace(PHOTO_EXT, "");
    const key = normalizeName(base);
    const info = await stat(join(photoDir, file));
    const current = byKey.get(key);
    if (!current || info.mtimeMs > current.mtimeMs)
      byKey.set(key, { file, base, key, mtimeMs: info.mtimeMs });
  }
  return { files, byKey };
}

function attachPhotos(products, photos) {
  const used = new Set();
  const aliases = [];
  const unmatched = [];
  for (const product of products) {
    const targetKey = PHOTO_ALIASES.get(product.key) ?? product.key;
    const photo = photos.byKey.get(targetKey);
    if (!photo || used.has(photo.file)) {
      unmatched.push({ name: product.name, row: product.row });
      continue;
    }
    used.add(photo.file);
    product.photoFile = photo.file;
    product.photoMode = targetKey === product.key ? "exact" : "alias";
    if (targetKey !== product.key)
      aliases.push({ name: product.name, file: photo.file });
  }
  const unused = photos.files.filter((file) => !used.has(file));
  return { aliases, unmatched, unused };
}

function nextSku(usedSkus) {
  let number = 1;
  while (usedSkus.has(`${SKU_PREFIX}-${String(number).padStart(3, "0")}`))
    number += 1;
  return `${SKU_PREFIX}-${String(number).padStart(3, "0")}`;
}

await loadEnvironment();
const dewandraDatabaseUrl = process.env.DATABASE_URL;
if (!dewandraDatabaseUrl)
  throw new Error("DATABASE_URL Dewandra Grup belum diatur.");

const stokRoot = resolve(
  argument(
    "stok-root",
    process.env.STOK_ROOT ||
      "C:\\Users\\user\\OneDrive\\Documents\\stok_barang",
  ),
);
const excelPath = resolve(
  root,
  argument("excel", "data/import/data_barang_elektronik.xlsx"),
);
const photoDir = resolve(root, "..", argument("photos", "foto elektronik"));

let stokEnv;
try {
  stokEnv = await readFile(join(stokRoot, ".env.local"), "utf8");
} catch {
  stokEnv = await readFile(join(stokRoot, ".env"), "utf8").catch(() => "");
}
const stokDatabaseUrl = parseEnvValue(stokEnv, "DATABASE_URL");
if (!stokDatabaseUrl)
  throw new Error(`DATABASE_URL stok tidak ditemukan di ${stokRoot}.`);

const { products, rekapPrices } = await readExcel();
const photos = await readPhotos();
const photoResult = attachPhotos(products, photos);
const priced = products.filter((product) => product.price > 0).length;

const dewandraPool = new Pool({
  connectionString: dewandraDatabaseUrl,
  max: 1,
});
const stokPool = new Pool({ connectionString: stokDatabaseUrl, max: 1 });

try {
  const dewandraStoreResult = await dewandraPool.query(
    "SELECT id, name FROM stores WHERE category = 'listrik' ORDER BY name LIMIT 1",
  );
  const dewandraStore = dewandraStoreResult.rows[0];
  if (!dewandraStore)
    throw new Error(
      "Toko Dewandra Grup dengan kategori listrik tidak ditemukan.",
    );

  const stokStoreResult = await stokPool.query(
    "SELECT id, name, code FROM stores WHERE code = $1 LIMIT 1",
    [STOK_STORE_CODE],
  );
  const stokStore = stokStoreResult.rows[0];
  if (!stokStore)
    throw new Error(
      `Toko stok dengan kode ${STOK_STORE_CODE} tidak ditemukan.`,
    );

  const linkResult = await dewandraPool.query(
    "SELECT * FROM inventory_store_links WHERE store_id = $1 LIMIT 1",
    [dewandraStore.id],
  );
  const storeLink = linkResult.rows[0] ?? null;
  if (storeLink && storeLink.inventory_store_id !== stokStore.id)
    console.warn(
      `Peringatan: link toko ${dewandraStore.name} menunjuk ${storeLink.inventory_store_id}, bukan ${stokStore.id}.`,
    );

  const dewandraProductsResult = await dewandraPool.query(
    "SELECT id, sku, name, image_url, sell_price FROM products WHERE store_id = $1",
    [dewandraStore.id],
  );
  const stokProductsResult = await stokPool.query(
    `SELECT id, sku, name, image_url, selling_price, current_stock, min_stock
     FROM products WHERE store_id = $1`,
    [stokStore.id],
  );

  const dewandraByName = new Map();
  const dewandraBySku = new Map();
  for (const row of dewandraProductsResult.rows) {
    dewandraByName.set(normalizeName(row.name), row);
    dewandraBySku.set(row.sku, row);
  }
  const stokByName = new Map();
  const stokBySku = new Map();
  for (const row of stokProductsResult.rows) {
    stokByName.set(normalizeName(row.name), row);
    stokBySku.set(row.sku, row);
  }

  const usedSkus = new Set([
    ...dewandraProductsResult.rows.map((row) => row.sku),
    ...stokProductsResult.rows.map((row) => row.sku),
  ]);
  const prepared = [];
  for (const product of products) {
    const existingDewandra = dewandraByName.get(product.key) ?? null;
    const existingStok = stokByName.get(product.key) ?? null;
    let sku = existingDewandra?.sku ?? existingStok?.sku ?? null;
    if (!sku) {
      sku = nextSku(usedSkus);
      usedSkus.add(sku);
    }
    if (
      existingDewandra &&
      existingStok &&
      existingDewandra.sku !== existingStok.sku
    )
      console.warn(
        `Peringatan: SKU berbeda untuk ${product.name}: ${existingDewandra.sku} / ${existingStok.sku}`,
      );
    prepared.push({ ...product, sku, existingDewandra, existingStok });
  }

  if (ONLY) {
    const keys = new Set(ONLY.split("|").map(normalizeName));
    for (const key of keys) {
      if (!prepared.some((product) => product.key === key))
        console.warn(`Filter tidak menemukan produk: ${key}`);
    }
    const selected = prepared.filter((product) => keys.has(product.key));
    prepared.splice(0, prepared.length, ...selected);
    if (prepared.length === 0)
      throw new Error("Filter --only tidak cocok dengan produk mana pun.");
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    apply: APPLY,
    excelPath,
    photoDir,
    stokRoot,
    stores: { dewandra: dewandraStore, stok: stokStore, link: storeLink },
    counts: {
      products: products.length,
      selected: prepared.length,
      photos: photos.files.length,
      aliases: photoResult.aliases.length,
      unmatched: photoResult.unmatched.length,
      unusedPhotos: photoResult.unused.length,
      priced,
      rekapPrices: rekapPrices.size,
      existingDewandra: dewandraProductsResult.rowCount,
      existingStok: stokProductsResult.rowCount,
    },
    aliases: photoResult.aliases,
    unmatched: photoResult.unmatched,
    unusedPhotos: photoResult.unused,
    products: prepared.map((product) => ({
      row: product.row,
      sku: product.sku,
      name: product.name,
      price: product.price,
      priceSource: product.priceSource,
      photo: product.photoFile ?? null,
      photoMode: product.photoMode ?? null,
      existingDewandra: Boolean(product.existingDewandra),
      existingStok: Boolean(product.existingStok),
    })),
    errors: [],
  };

  console.log(
    `Produk ${products.length} | foto ${photos.files.length} | cocok ${products.length - photoResult.unmatched.length} | tanpa foto ${photoResult.unmatched.length} | foto sisa ${photoResult.unused.length} | harga ${priced}`,
  );
  if (ONLY) console.log(`Dipilih ${prepared.length} produk.`);
  if (photoResult.aliases.length) {
    console.log("Alias foto:");
    for (const alias of photoResult.aliases)
      console.log(`  - ${alias.name} -> ${alias.file}`);
  }
  if (photoResult.unmatched.length) {
    console.log("Tanpa foto:");
    for (const row of photoResult.unmatched)
      console.log(`  - ${row.name} (baris ${row.row})`);
  }
  console.log(
    `Toko: ${dewandraStore.name} / ${stokStore.name} (${stokStore.code})`,
  );

  if (!APPLY) {
    console.log("Mode dry-run. Jalankan dengan --apply untuk menulis.");
    await mkdir(join(root, "backups"), { recursive: true });
    await writeFile(
      join(root, "backups", "electronics-import-preview.json"),
      `${JSON.stringify(summary, null, 2)}\n`,
    );
    process.exitCode = 0;
  } else {
    const outputDir = resolve(root, "public/products");
    const stokOutputDir = resolve(stokRoot, "public/products");
    await mkdir(outputDir, { recursive: true });
    await mkdir(stokOutputDir, { recursive: true });

    for (const product of prepared) {
      if (!product.photoFile) continue;
      try {
        const input = await readFile(join(photoDir, product.photoFile));
        const pipeline = sharp(input).rotate();
        let output;
        if (FIT === "contain") {
          output = await pipeline
            .resize(560, 560, { fit: "contain", background: "#ffffff" })
            .extend({
              top: 20,
              bottom: 20,
              left: 20,
              right: 20,
              background: "#ffffff",
            })
            .flatten({ background: "#ffffff" })
            .webp({ quality: 82 })
            .toBuffer();
        } else {
          output = await pipeline
            .resize(600, 600, { fit: "cover", position: "attention" })
            .webp({ quality: 82 })
            .toBuffer();
        }
        const fileName = `${product.sku}.webp`;
        await writeFile(join(outputDir, fileName), output);
        await writeFile(join(stokOutputDir, fileName), output);
        product.imageUrl = `/products/${fileName}`;
      } catch (error) {
        summary.errors.push({
          sku: product.sku,
          name: product.name,
          stage: "image",
          message: error.message,
        });
        product.imageUrl = null;
      }
    }

    const stokByProductId = new Map();
    await stokPool.query("BEGIN");
    try {
      for (const product of prepared) {
        let row;
        if (product.existingStok) {
          const result = await stokPool.query(
            `UPDATE products
             SET name = $2,
                 image_url = COALESCE($3, image_url),
                 category = COALESCE(category, 'Elektronik'),
                 selling_price = CASE
                   WHEN selling_price::numeric <= 0 AND $4::numeric > 0 THEN $4
                   ELSE selling_price
                 END,
                 updated_at = now()
             WHERE id = $1
             RETURNING id, sku, name, unit, selling_price, current_stock, min_stock`,
            [
              product.existingStok.id,
              product.name,
              product.imageUrl ?? null,
              product.price,
            ],
          );
          row = result.rows[0];
        } else {
          const result = await stokPool.query(
            `INSERT INTO products
               (store_id, sku, name, category, unit, price, purchase_price,
                selling_price, min_stock, current_stock, image_url, is_active)
             VALUES ($1, $2, $3, 'Elektronik', 'pcs', 0, 0, $4, 0, 0, $5, true)
             RETURNING id, sku, name, unit, selling_price, current_stock, min_stock`,
            [
              stokStore.id,
              product.sku,
              product.name,
              product.price,
              product.imageUrl ?? null,
            ],
          );
          row = result.rows[0];
        }
        product.stokId = row.id;
        stokByProductId.set(product.sku, row);
      }
      await stokPool.query("COMMIT");
    } catch (error) {
      await stokPool.query("ROLLBACK");
      throw error;
    }

    await dewandraPool.query("BEGIN");
    try {
      for (const product of prepared) {
        const stokRow = stokByProductId.get(product.sku);
        let dewandraRow;
        if (product.existingDewandra) {
          const result = await dewandraPool.query(
            `UPDATE products
             SET name = $2,
                 image_url = COALESCE($3, image_url),
                 sell_price = CASE
                   WHEN sell_price::numeric <= 0 AND $4::numeric > 0 THEN $4
                   ELSE sell_price
                 END,
                 updated_at = now()
             WHERE id = $1
             RETURNING id, sku, name`,
            [
              product.existingDewandra.id,
              product.name,
              product.imageUrl ?? null,
              product.price,
            ],
          );
          dewandraRow = result.rows[0];
        } else {
          const result = await dewandraPool.query(
            `INSERT INTO products
               (store_id, sku, name, unit, sell_price, buy_price,
                stock_current, stock_min, image_url, is_active)
             VALUES ($1, $2, $3, 'pcs', $4, 0, 0, 0, $5, true)
             RETURNING id, sku, name`,
            [
              dewandraStore.id,
              product.sku,
              product.name,
              product.price,
              product.imageUrl ?? null,
            ],
          );
          dewandraRow = result.rows[0];
        }

        const conflict = await dewandraPool.query(
          "SELECT product_id FROM inventory_product_links WHERE inventory_product_id = $1 LIMIT 1",
          [stokRow.id],
        );
        if (
          conflict.rowCount > 0 &&
          conflict.rows[0].product_id !== dewandraRow.id
        ) {
          summary.errors.push({
            sku: product.sku,
            name: product.name,
            stage: "link",
            message: `Inventory product sudah terhubung ke produk lain ${conflict.rows[0].product_id}.`,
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
      await dewandraPool.query("COMMIT");
    } catch (error) {
      await dewandraPool.query("ROLLBACK");
      throw error;
    }

    await mkdir(join(root, "backups"), { recursive: true });
    const stamp = new Date()
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\..+/, "");
    const reportPath = join(
      root,
      "backups",
      `electronics-import-${stamp}.json`,
    );
    await writeFile(reportPath, `${JSON.stringify(summary, null, 2)}\n`);
    console.log(`Selesai. Laporan: ${reportPath}`);
  }
} finally {
  await dewandraPool.end();
  await stokPool.end();
}
