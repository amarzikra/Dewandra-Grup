import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import ExcelJS from "exceljs";
import { Pool } from "pg";
import sharp from "sharp";
import { loadEnvironment, root } from "./lib.mjs";

const APPLY = process.argv.includes("--apply");
const FIT = argument("fit", "contain");
const ONLY = argument("only", null);
const SKU_PREFIX = "FRN";
const STORE_SLUG = "furniture";
const PHOTO_EXT = /\.(jpe?g|png|webp|avif)$/i;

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
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(text))
    return Number(text.replaceAll(".", "").replace(",", ".")) || 0;
  const parsed = Number(text.replace(/[^\d]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

async function readExcel(excelPath) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(excelPath);
  const sheet = workbook.getWorksheet("Daftar Barang");
  if (!sheet) throw new Error("Sheet 'Daftar Barang' tidak ditemukan.");

  const products = [];
  const byKey = new Map();
  for (let row = 3; row <= sheet.rowCount; row += 1) {
    const cells = sheet.getRow(row);
    const name = cellText(cells.getCell(42).value);
    if (!name) continue;
    const key = normalizeName(name);
    if (byKey.has(key)) continue;
    const photo = cellText(cells.getCell(47).value);
    const product = {
      row,
      name,
      key,
      category: cellText(cells.getCell(41).value),
      unit: cellText(cells.getCell(43).value) || "pcs",
      price: parsePrice(cells.getCell(44).value),
      skuFromExcel: cellText(cells.getCell(49).value),
      photoFromExcel: photo,
    };
    byKey.set(key, product);
    products.push(product);
  }
  return products;
}

async function readPhotos(photoDir) {
  const files = (await readdir(photoDir)).filter((file) =>
    PHOTO_EXT.test(file),
  );
  const byKey = new Map();
  for (const file of files) {
    const key = normalizeName(file.replace(PHOTO_EXT, ""));
    const info = await stat(join(photoDir, file));
    const current = byKey.get(key);
    if (!current || info.mtimeMs > current.mtimeMs)
      byKey.set(key, { file, key, mtimeMs: info.mtimeMs });
  }
  return { files, byKey };
}

async function attachPhotos(products, photos, photoDir) {
  const used = new Set();
  const aliases = [];
  const unmatched = [];
  for (const product of products) {
    const listed = product.photoFromExcel;
    let photo =
      listed && (await stat(join(photoDir, listed)).catch(() => null))
        ? { file: listed }
        : null;
    let mode = "excel";
    if (!photo) {
      photo = photos.byKey.get(product.key);
      mode = "nama";
    }
    if (!photo || used.has(photo.file)) {
      unmatched.push({ name: product.name, row: product.row });
      continue;
    }
    used.add(photo.file);
    product.photoFile = photo.file;
    product.photoMode = mode;
    if (mode === "nama") aliases.push({ name: product.name, file: photo.file });
  }
  return {
    aliases,
    unmatched,
    unused: photos.files.filter((file) => !used.has(file)),
  };
}

function nextSku(usedSkus) {
  let number = 1;
  while (usedSkus.has(`${SKU_PREFIX}-${String(number).padStart(3, "0")}`))
    number += 1;
  return `${SKU_PREFIX}-${String(number).padStart(3, "0")}`;
}

await loadEnvironment();
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL belum diatur. Jalankan npm run setup.");

const workspace = resolve(root, "..");
const excelPath = resolve(
  workspace,
  argument("excel", "update_barang_toko.xlsx"),
);
const photoDir = resolve(workspace, argument("photos", "foto furnitur"));
const outputDir = resolve(root, "public/products");

const products = await readExcel(excelPath);
const photos = await readPhotos(photoDir);
const photoResult = await attachPhotos(products, photos, photoDir);
const priced = products.filter((product) => product.price > 0).length;

const pool = new Pool({ connectionString: url, max: 1 });
try {
  const storeResult = await pool.query(
    "SELECT id, name FROM stores WHERE slug = $1 LIMIT 1",
    [STORE_SLUG],
  );
  const store = storeResult.rows[0];
  if (!store)
    throw new Error(`Toko dengan slug ${STORE_SLUG} tidak ditemukan.`);

  const currentResult = await pool.query(
    `SELECT id, sku, name, sell_price, image_url
     FROM products WHERE store_id = $1`,
    [store.id],
  );
  const bySku = new Map(currentResult.rows.map((row) => [row.sku, row]));
  const byName = new Map(
    currentResult.rows.map((row) => [normalizeName(row.name), row]),
  );
  const usedSkus = new Set(currentResult.rows.map((row) => row.sku));
  const prepared = [];
  for (const product of products) {
    const existing =
      (product.skuFromExcel && bySku.get(product.skuFromExcel)) ||
      byName.get(product.key) ||
      null;
    let sku = existing?.sku ?? product.skuFromExcel ?? nextSku(usedSkus);
    if (sku !== product.skuFromExcel && bySku.has(sku)) {
      sku = nextSku(usedSkus);
    }
    usedSkus.add(sku);
    prepared.push({ ...product, sku, existing });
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
    store,
    counts: {
      excel: products.length,
      selected: prepared.length,
      photos: photos.files.length,
      matched: prepared.filter((product) => product.photoFile).length,
      aliases: photoResult.aliases.length,
      unmatched: photoResult.unmatched.length,
      unusedPhotos: photoResult.unused.length,
      priced,
      existing: currentResult.rowCount,
    },
    aliases: photoResult.aliases,
    unmatched: photoResult.unmatched,
    unusedPhotos: photoResult.unused,
    products: prepared.map((product) => ({
      row: product.row,
      sku: product.sku,
      name: product.name,
      category: product.category,
      unit: product.unit,
      price: product.price,
      photo: product.photoFile ?? null,
      photoMode: product.photoMode ?? null,
      existing: Boolean(product.existing),
    })),
    errors: [],
  };

  console.log(
    `Barang Excel: ${products.length} | foto: ${photos.files.length} | cocok: ${products.length - photoResult.unmatched.length} | tanpa foto: ${photoResult.unmatched.length} | harga: ${priced}`,
  );
  if (ONLY) console.log(`Dipilih ${prepared.length} produk.`);
  if (photoResult.unmatched.length) {
    console.log("Tanpa foto:");
    for (const item of photoResult.unmatched)
      console.log(`  - ${item.name} (baris ${item.row})`);
  }
  console.log(`Toko: ${store.name}`);

  await mkdir(join(root, "backups"), { recursive: true });
  if (!APPLY) {
    console.log("Mode dry-run. Jalankan dengan --apply untuk menyimpan.");
    await writeFile(
      join(root, "backups", "furniture-import-preview.json"),
      `${JSON.stringify(summary, null, 2)}\n`,
    );
  } else {
    await mkdir(outputDir, { recursive: true });
    for (const product of prepared) {
      if (!product.photoFile) continue;
      try {
        const input = await readFile(join(photoDir, product.photoFile));
        let pipeline = sharp(input).rotate();
        pipeline =
          FIT === "contain"
            ? pipeline.resize(600, 600, {
                fit: "contain",
                background: "#ffffff",
              })
            : pipeline.resize(600, 600, {
                fit: "cover",
                position: "attention",
              });
        const output = await pipeline
          .flatten({ background: "#ffffff" })
          .webp({ quality: 82 })
          .toBuffer();
        const fileName = `${product.sku}.webp`;
        await writeFile(join(outputDir, fileName), output);
        product.imageUrl = `/products/${fileName}`;
      } catch (error) {
        summary.errors.push({
          sku: product.sku,
          name: product.name,
          stage: "image",
          message: error.message,
        });
      }
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const product of prepared) {
        const sellPrice = product.price > 0 ? product.price.toFixed(2) : "0.00";
        const manual = product.price <= 0;
        if (product.existing) {
          await client.query(
            `UPDATE products
             SET name = $2,
                 unit = $3,
                 description = $4,
                 sell_price = $5,
                 image_url = COALESCE($6, image_url),
                 price_is_manual = $7,
                 updated_at = now()
             WHERE id = $1`,
            [
              product.existing.id,
              product.name,
              product.unit,
              product.category,
              sellPrice,
              product.imageUrl ?? null,
              manual,
            ],
          );
        } else {
          await client.query(
            `INSERT INTO products
               (store_id, sku, name, unit, sell_price, buy_price,
                stock_current, stock_min, description, image_url,
                price_is_manual, is_active)
             VALUES ($1, $2, $3, $4, $5, 0, 0, 0, $6, $7, $8, true)`,
            [
              store.id,
              product.sku,
              product.name,
              product.unit,
              sellPrice,
              product.category,
              product.imageUrl ?? null,
              manual,
            ],
          );
        }
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    const stamp = new Date()
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\..+/, "");
    const reportPath = join(root, "backups", `furniture-import-${stamp}.json`);
    await writeFile(reportPath, `${JSON.stringify(summary, null, 2)}\n`);
    console.log(
      `Selesai. ${prepared.length} produk di toko ${store.name}. Laporan: ${reportPath}`,
    );
    if (summary.errors.length)
      console.log(`Gagal memproses foto: ${summary.errors.length}.`);
  }
} finally {
  await pool.end();
}
