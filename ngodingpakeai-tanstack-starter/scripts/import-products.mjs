import { copyFile, mkdir, readdir } from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";
import ExcelJS from "exceljs";
import { Pool } from "pg";
import { loadEnvironment, root } from "./lib.mjs";
import {
  normalizeProductName,
  parsePrice,
  productKeyForPhoto,
} from "../src/lib/product-import.ts";

const IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];
const STORE_SLUG = "pupuk";

function argument(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1]
    ? process.argv[index + 1]
    : fallback;
}

function cellText(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "object" && "text" in value)
    return String(value.text ?? "").trim();
  if (typeof value === "object" && "richText" in value)
    return value.richText
      .map((part) => part.text)
      .join("")
      .trim();
  return String(value).trim();
}

await loadEnvironment();
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL belum diatur. Jalankan npm run setup.");

const workspace = resolve(root, "..");
const excelPath = resolve(
  workspace,
  argument("excel", "data/import/data_barang_dengan_kolom_gambar.xlsx"),
);
const photosDir = resolve(workspace, argument("photos", "foto barang"));
const publicProducts = resolve(root, "public/products");

const workbook = new ExcelJS.Workbook();
await workbook.xlsx.readFile(excelPath);
const sheet = workbook.worksheets[0];
if (!sheet) throw new Error("Workbook tidak memiliki worksheet.");

const photoFiles = (await readdir(photosDir)).filter((file) =>
  IMAGE_EXTENSIONS.includes(extname(file).toLowerCase()),
);
const photosByName = new Map();
for (const file of photoFiles) {
  const key = productKeyForPhoto(basename(file, extname(file)));
  photosByName.set(key, join(photosDir, file));
}

const pool = new Pool({ connectionString: url, max: 1 });
try {
  const { rows: storeRows } = await pool.query(
    "SELECT id FROM stores WHERE slug = $1 LIMIT 1",
    [STORE_SLUG],
  );
  const store = storeRows[0];
  if (!store)
    throw new Error(`Toko dengan slug ${STORE_SLUG} tidak ditemukan.`);

  const { rows: existing } = await pool.query(
    "SELECT id, sku, name, image_url FROM products WHERE store_id = $1",
    [store.id],
  );
  const byName = new Map(
    existing.map((row) => [normalizeProductName(row.name), row]),
  );
  let nextNumber =
    existing.reduce((max, row) => {
      const match = /^PUP-(\d+)$/.exec(row.sku ?? "");
      return match ? Math.max(max, Number(match[1])) : max;
    }, 0) + 1;

  await mkdir(publicProducts, { recursive: true });

  let inserted = 0;
  let updated = 0;
  let photosCopied = 0;
  const missingPhotos = [];
  const usedPhotos = new Set();

  for (let rowNumber = 3; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const name = cellText(sheet.getCell(rowNumber, 1).value);
    const price = parsePrice(sheet.getCell(rowNumber, 2).value);
    if (!name || price <= 0) continue;

    const key = normalizeProductName(name);
    const photoPath = photosByName.get(key);
    if (photoPath) {
      usedPhotos.add(
        normalizeProductName(basename(photoPath, extname(photoPath))),
      );
    } else missingPhotos.push(name);

    const current = byName.get(normalizeProductName(name));
    let sku = current?.sku;
    let imageUrl = null;

    if (photoPath && !current?.image_url) {
      const extension = extname(photoPath).toLowerCase();
      if (!sku) sku = `PUP-${String(nextNumber).padStart(3, "0")}`;
      const target = join(publicProducts, `${sku}${extension}`);
      await copyFile(photoPath, target);
      imageUrl = `/products/${sku}${extension}`;
      photosCopied += 1;
    }

    if (current) {
      await pool.query(
        `UPDATE products
         SET sell_price = $1, image_url = COALESCE($2, image_url), updated_at = now()
         WHERE id = $3`,
        [price.toFixed(2), imageUrl, current.id],
      );
      updated += 1;
      continue;
    }

    if (!sku) sku = `PUP-${String(nextNumber).padStart(3, "0")}`;
    await pool.query(
      `INSERT INTO products
        (store_id, sku, name, unit, sell_price, buy_price, stock_current, stock_min, description, image_url, is_active)
       VALUES ($1,$2,$3,'pcs',$4,0,0,0,'',$5,true)`,
      [store.id, sku, name, price.toFixed(2), imageUrl],
    );
    byName.set(normalizeProductName(name), { id: null, sku, name });
    nextNumber += 1;
    inserted += 1;
  }

  const unusedPhotos = photoFiles.filter(
    (file) =>
      !usedPhotos.has(normalizeProductName(basename(file, extname(file)))),
  );

  console.log(
    `Import selesai: ${inserted} barang ditambahkan, ${updated} diperbarui, ${photosCopied} foto disalin.`,
  );
  console.log(
    `Barang tanpa foto: ${missingPhotos.length}. Contoh: ${missingPhotos.slice(0, 8).join(", ") || "-"}`,
  );
  console.log(
    `Foto belum terpakai: ${unusedPhotos.length}. Contoh: ${unusedPhotos.slice(0, 8).join(", ") || "-"}`,
  );
} finally {
  await pool.end();
}
