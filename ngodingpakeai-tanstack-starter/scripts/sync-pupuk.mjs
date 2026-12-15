import { copyFile, mkdir, readdir } from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";
import ExcelJS from "exceljs";
import { Pool } from "pg";
import { loadEnvironment, root } from "./lib.mjs";
import {
  normalizeProductName,
  parsePrice,
} from "../src/lib/product-import.ts";

const STORE_SLUG = "pupuk";
const IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];
const UNIT_PATTERN =
  /\b\d+\s*(liter|ltr|l|ml|gram|gr|g|kg|pcs|bungkus)\b/gi;
const KILO_PRICE_PATTERN = /^\s*\d+(?:[.,]\d+)?\s*kg\s*$/i;
const PREFIXES = [
  "benih",
  "herbisida",
  "pestisida",
  "fungisida",
  "insektisida",
  "rodentisida",
  "pupuk",
  "makanan basah kucing",
  "makanan kucing",
  "makanan ayam",
  "pakan ayam",
  "pakan burung",
  "pakan ikan",
  "pakan ternak",
  "vitamin ayam",
  "tanaman",
  "pertanian",
  "kucing",
  "ayam",
  "burung",
  "ikan",
  "zpt",
  "obat",
  "produk",
];

const EXCEL_TO_DB = new Map([
  ["klep karet tangki solo", "klep karet tangki"],
  ["cypiran 100 gram", "cyipran 100 gram"],
  ["kresnakum", "kresdakom"],
  ["buncis unggul", "buncis unggul patriot"],
  ["bayam merah", "bayam red"],
  ["terong dadali", "terong unggul"],
  ["asiapon", "asiopon"],
  ["magnesium sulfate", "magnesium"],
  ["carboron 2kg", "carbonara 2kg"],
  ["carboron 1kg", "carbonara 1kg"],
  ["gc love bird kotak", "gc love bird 450"],
  ["flash up 5l", "flush up 5l"],
  ["zet up 5l", "zat up 5l"],
  ["kresnaxone 20l", "kresnawan 20l"],
  ["supertox", "supretox 20l"],
  ["supretox 5l", "supretox 5l"],
]);

const NAME_OVERRIDES = new Map([
  ["supertox", "Supretox 20L"],
  ["supretox 5l", "Supretox 4 liter"],
  ["cabe rawit merapi", "benih Cabe Rawit Merapi"],
]);

const SKIP_NAMES = new Set([
  "insektisida besvidor",
  "kcl plastik",
  "shampo daffa pet shop",
  "tempat minum air burung",
  "sanvid 100 gram",
  "samporan sprayer",
  "rutuna f1",
  "trimezyn s (tempat minum ayam besar)",
]);

const DELETE_SKUS = ["PUP-152", "PUP-213"];

const PHOTO_ALIASES = new Map([
  ["kcl", "kcl biasa.jpeg"],
  ["mutiara", "mutiara 16-16-16.jpeg"],
  ["yara mila", "yara mila 16-16-16.jpeg"],
  ["kurnia organik", "pupuk Kurnia ganik.jpeg"],
  ["kurnia", "pupuk Kurnia ganik.jpeg"],
  ["excel orange", "excel oren.jpeg"],
  ["gagang tangki solo rigi", "Gagang tangki solo gerigi.jpg"],
  ["metsol 5 gram", "herbisida pestisida Metsul 5 gram.jpeg"],
  ["methaben 5 gram", "herbisida pestisida Metaben 5 gram.jpeg"],
  ["gas stick", "herbisida GasStick 1 liter.jpeg"],
  ["kran elektrik & manual", "kran sprayer Kran elektrik & manual.jpg"],
  ["polybag", "polybag tanaman Polybag.png"],
  ["insektisida besvidor", "insektisida besvidor.jpeg"],
  ["gambas haroman", "benih Gambas Hanoman F1.jpg"],
  ["caisim unggul", "benih Caisim Unggul garuda.jpg"],
  ["grandia gambas", "hibrida F1 Grandia Gambas.jpeg"],
  ["timun hibrida", "Timun Hibrida bungas F1.jpg"],
  ["bimolon", "Bimolon 680 ec.jpeg"],
  ["vigrow", "Vigrow super.jpeg"],
  ["antonik", "zpt atonik Antonik.jpg"],
  ["magnesium", "pupuk Magnesium sulfate.webp"],
  ["carbonara 2kg", "Carboron 2kg.jpeg"],
  ["carbonara 1kg", "Carboron 1kg.jpeg"],
  ["hiprovete a594", "pakan ayam hi pro vite A594.jpeg"],
  ["hiprovete a591", "pakan ayam hi pro vite A591.jpeg"],
  ["kangkung sanghai / shanghai", "benih Kangkung Shanghai.jpeg"],
  ["vita chick 5gr", "vitamin ayam Vita Chick 5gr.jpeg"],
  ["antracol 250", "fungisida Antracol 250 g.webp"],
  ["tali bell", "tali pertanian Tali bell.jpeg"],
  ["gc crumble merah 450", "pakan burung gold coin GC Crumble Merah 450.jpeg"],
  ["gc seaweed 450", "pakan burung gold coin GC Seaweed 450.jpeg"],
  ["gc perkutut 450", "pakan burung gold coin GC Perkutut 450.jpeg"],
  ["gc crumble merah 250", "pakan burung gold coin GC Crumble Merah 250.jpg"],
  ["gc seaweed 250gr", "pakan burung gold coin GC Seaweed 250gr.webp"],
  ["gc perkutut 250", "pakan burung gold coin GC Perkutut 250.webp"],
  ["gc love bird 450", "pakan burung gold coin GC Love bird 450.jpeg"],
  ["gc love bird 250", "pakan burung gold coin GC Love bird 250.jpg"],
  ["dolomit", "pupuk Dolomit ads.jpeg"],
  ["dedak", "dedak pakan ternak.jpeg"],
  ["semprot 2l", "botol semprotan tanaman 2L.jpeg"],
  ["semprot 3l", "botol semprotan tanaman 3L.jpeg"],
  ["semprot kecil", "botol semprotan tanaman kecil.webp"],
  ["quicpro 5l", "herbisida Quickpro 5L.jpeg"],
  ["flush up 5l", "herbisida Flash Up 5L.jpeg"],
  ["zat up 5l", "Zet Up 5L.jpeg"],
  ["kresnawan 20l", "herbisida Kresnaxone 20L.jpeg"],
  ["nozel elektrik", "nozel sprayer elektrik.jpeg"],
  ["nozel kuningan solo", "nozel kuningan sprayer solo.jpeg"],
]);

const PHOTO_OVERRIDES = new Map([
  ["supretox 5l", "herbisida Supretox 4L.jpeg"],
  ["gc love bird kotak", "gc love bird kotak.jpeg"],
  ["cabe rawit kerinci", "benih Cabe Rawit Kerinci.jpeg"],
  ["kresnakum", "herbisida pestisida Kresnakum.webp"],
]);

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
    return value.richText.map((part) => part.text).join("").trim();
  return String(value).trim();
}

function canonical(value) {
  let text = normalizeProductName(value)
    .replace(/\([^)]*\)/g, " ")
    .replace(UNIT_PATTERN, " ")
    .replace(/\s+/g, " ")
    .trim();
  let previous;
  do {
    previous = text;
    for (const prefix of PREFIXES) {
      text = text.replace(new RegExp(`^${prefix}\\s+`), " ");
    }
    text = text.replace(/\s+/g, " ").trim();
  } while (text !== previous);
  return text;
}

await loadEnvironment();
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL belum diatur. Jalankan npm run setup.");

const apply = process.argv.includes("--apply");
const workspace = resolve(root, "..");
const excelPath = resolve(workspace, argument("excel", "data barang.xlsx"));
const photosDir = resolve(workspace, argument("photos", "foto pupuk"));
const publicProducts = resolve(root, "public/products");

const workbook = new ExcelJS.Workbook();
await workbook.xlsx.readFile(excelPath);
const sheet = workbook.worksheets[0];
if (!sheet) throw new Error("Workbook tidak memiliki worksheet.");

const items = new Map();
for (let rowNumber = 3; rowNumber <= sheet.rowCount; rowNumber += 1) {
  const name = cellText(sheet.getCell(rowNumber, 1).value);
  if (!name) continue;
  const key = normalizeProductName(name);
  if (SKIP_NAMES.has(key) || items.has(key)) continue;
  const raw = cellText(sheet.getCell(rowNumber, 2).value);
  items.set(key, {
    name,
    targetName: NAME_OVERRIDES.get(key) ?? name,
    price: parsePrice(raw),
    isPerKilo: KILO_PRICE_PATTERN.test(raw),
  });
}

const photoFiles = (await readdir(photosDir)).filter((file) =>
  IMAGE_EXTENSIONS.includes(extname(file).toLowerCase()),
);
const photoByCanonical = new Map();
for (const file of photoFiles) {
  const key = canonical(basename(file, extname(file)));
  if (!photoByCanonical.has(key)) photoByCanonical.set(key, file);
}

function photoFor(key, name) {
  const override = PHOTO_OVERRIDES.get(key);
  if (override && photoFiles.includes(override)) return override;
  const alias = PHOTO_ALIASES.get(key);
  if (alias && photoFiles.includes(alias)) return alias;
  return photoByCanonical.get(canonical(name)) ?? null;
}

const pool = new Pool({ connectionString: url, max: 1 });
try {
  const { rows: storeRows } = await pool.query(
    "SELECT id FROM stores WHERE slug = $1 LIMIT 1",
    [STORE_SLUG],
  );
  const store = storeRows[0];
  if (!store) throw new Error(`Toko dengan slug ${STORE_SLUG} tidak ditemukan.`);

  const { rows: products } = await pool.query(
    `SELECT id, sku, name, unit, sell_price, image_url, price_is_manual, retail_unit
     FROM products WHERE store_id = $1`,
    [store.id],
  );
  const dbByName = new Map(
    products.map((product) => [normalizeProductName(product.name), product]),
  );

  let nextNumber =
    products.reduce((max, product) => {
      const match = /^PUP-(\d+)$/.exec(product.sku ?? "");
      return match ? Math.max(max, Number(match[1])) : max;
    }, 0) + 1;

  const actions = [];
  const matchedIds = new Set();
  for (const [key, item] of items) {
    const alias = EXCEL_TO_DB.get(key);
    const current =
      dbByName.get(normalizeProductName(item.targetName)) ??
      (alias ? dbByName.get(alias) : null);
    const override = PHOTO_OVERRIDES.get(key);
    const photo = current
      ? override && photoFiles.includes(override)
        ? override
        : null
      : photoFor(key, item.name);
    if (current) {
      matchedIds.add(current.id);
      actions.push({ type: "update", item, current, photo });
    } else {
      actions.push({
        type: "insert",
        item,
        sku: `PUP-${String(nextNumber++).padStart(3, "0")}`,
        photo,
      });
    }
  }

  for (const product of products) {
    if (matchedIds.has(product.id)) continue;
    actions.push({ type: "outside", current: product });
  }

  const summary = {
    insert: 0,
    rename: 0,
    price: 0,
    manual: 0,
    photo: 0,
    delete: 0,
  };
  for (const action of actions) {
    if (action.type === "insert") {
      summary.insert += 1;
      if (action.item.isPerKilo) summary.manual += 1;
      if (action.photo) summary.photo += 1;
    }
    if (action.current && action.item) {
      if (action.item.price > 0 && !action.item.isPerKilo &&
          Number(action.current.sell_price ?? 0) !== action.item.price)
        summary.price += 1;
      if (action.item.isPerKilo && !action.current.price_is_manual)
        summary.manual += 1;
      if (action.photo && action.current.image_url !== `/products/${basename(action.photo, extname(action.photo))}.webp` &&
          action.current.image_url !== `/products/${basename(action.photo, extname(action.photo))}`)
        summary.photo += 1;
    }
  }

  console.log(`MODE: ${apply ? "APPLY" : "DRY RUN"}`);
  console.log(
    `Excel diproses: ${items.size} | DB pupuk: ${products.length} | foto lokal: ${photoFiles.length}`,
  );
  console.log(
    `Tambah: ${summary.insert} | rename: ${summary.rename} | harga diubah: ${summary.price} | mode manual: ${summary.manual} | foto disalin: ${summary.photo} | hapus: ${DELETE_SKUS.length}`,
  );
  console.log("Rename: tidak diterapkan (nama DB dipertahankan).");
  console.log(
    "Hapus:",
    DELETE_SKUS.join(" | "),
  );
  console.log(
    "Di luar Excel (dibiarkan):",
    actions.filter((action) => action.type === "outside")
      .map((action) => `${action.current.sku} ${action.current.name}`).join(" | ") || "-",
  );

  if (!apply) {
    console.log("Jalankan dengan --apply untuk menyimpan perubahan.");
  } else {
    await mkdir(publicProducts, { recursive: true });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("DELETE FROM products WHERE sku = ANY($1)", [DELETE_SKUS]);

      for (const action of actions) {
        if (action.type === "outside") continue;
        const { item } = action;
        const targetName = item.targetName;
        const isManual = item.isPerKilo;
        let imageUrl = action.current?.image_url ?? null;
        let sku = action.current?.sku;

        if (action.photo) {
          const extension = extname(action.photo).toLowerCase();
          if (!sku) sku = action.sku;
          const target = join(publicProducts, `${sku}${extension}`);
          await copyFile(join(photosDir, action.photo), target);
          imageUrl = `/products/${sku}${extension}`;
        }

        if (action.type === "insert") {
          await client.query(
            `INSERT INTO products
              (store_id, sku, name, unit, sell_price, buy_price, stock_current, stock_min, description, image_url, is_active, price_is_manual)
             VALUES ($1,$2,$3,$4,$5,0,0,0,'',$6,true,$7)`,
            [
              store.id,
              sku,
              targetName,
              isManual ? "kg" : "pcs",
              item.price > 0 && !isManual ? item.price.toFixed(2) : "0.00",
              imageUrl,
              isManual,
            ],
          );
        } else {
          const hasRetailUnit = Boolean(action.current.retail_unit);
          const price =
            item.price > 0 && !isManual && !hasRetailUnit
              ? item.price.toFixed(2)
              : action.current.sell_price;
          await client.query(
            `UPDATE products SET name = $1, unit = $2, sell_price = $3,
               image_url = $4, price_is_manual = $5, updated_at = now()
              WHERE id = $6`,
            [
              action.current.name,
              hasRetailUnit
                ? action.current.unit ?? "pcs"
                : isManual
                  ? "kg"
                  : "pcs",
              price,
              imageUrl,
              hasRetailUnit ? action.current.price_is_manual : isManual,
              action.current.id,
            ],
          );
        }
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
