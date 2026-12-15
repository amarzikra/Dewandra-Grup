import { mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import ExcelJS from "exceljs";
import { Pool } from "pg";
import sharp from "sharp";
import { loadEnvironment, root } from "./lib.mjs";

const APPLY = process.argv.includes("--apply");
const PRUNE = process.argv.includes("--prune");
const LIMIT_INDEX = process.argv.indexOf("--limit");
const LIMIT = LIMIT_INDEX >= 0 ? Number(process.argv[LIMIT_INDEX + 1]) : Infinity;
const STOK_INDEX = process.argv.indexOf("--stok-root");
const STOK_ROOT =
  STOK_INDEX >= 0
    ? resolve(process.argv[STOK_INDEX + 1])
    : process.env.STOK_ROOT ||
      "C:\\Users\\user\\OneDrive\\Documents\\stok_barang";

const EXCEL_PATH = resolve(
  root,
  "data/import/data_barang_dengan_kolom_gambar.xlsx",
);
const PHOTO_DIR = resolve(root, "..", "foto pupuk");
const OUTPUT_DIR = resolve(root, "public/products");
const STOK_OUTPUT_DIR = resolve(STOK_ROOT, "public/products");
const BACKUP_DIR = resolve(root, "backups");
const STAMP = new Date()
  .toISOString()
  .replace(/[-:]/g, "")
  .replace(/\..+/, "");
const REPORT_PATH = join(BACKUP_DIR, `image-match-${STAMP}.json`);
const MANIFEST_PATH = join(BACKUP_DIR, "image-import-manifest.json");

const PHOTO_EXT = /\.(jpe?g|png|webp)$/i;
const UNIT_TOKENS = new Set([
  "l",
  "liter",
  "litre",
  "lt",
  "ml",
  "kg",
  "gr",
  "gram",
  "g",
  "pcs",
  "pc",
  "sachet",
  "botol",
  "rim",
  "lusin",
  "pack",
]);
const PREFIX_PHRASES = [
  ["herbisida", "pestisida"],
  ["makanan", "basah", "kucing"],
  ["makanan", "kucing"],
  ["pakan", "burung"],
  ["pakan", "ikan"],
  ["pakan", "ternak"],
  ["pakan", "ayam"],
  ["pakan"],
  ["vitamin", "ayam"],
  ["vitamin"],
  ["insektisida"],
  ["fungisida"],
  ["rodentisida"],
  ["herbisida"],
  ["pestisida"],
  ["pupuk"],
  ["benih"],
  ["zpt"],
  ["obat"],
  ["pertanian"],
  ["hibrida", "f1"],
  ["hibrida"],
];

const ALIASES = new Map([
  ["kcl", "kcl biasa"],
  ["excel orange", "excel oren"],
  ["sp 36", "pupuk sp 36"],
  ["gas stick", "herbisida gasstick 1 liter"],
  ["methaben 5 gram", "herbisida pestisida metaben 5 gram"],
  ["metsol 5 gram", "herbisida pestisida metsul 5 gram"],
  ["gagang tangki solo rigi", "gagang tangki solo gerigi"],
]);

function tokensOf(value) {
  return String(value)
    .normalize("NFKD")
    .toLowerCase()
    .replace(/(\d)([a-z])/g, "$1 $2")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

function stripPrefixes(tokens) {
  let out = tokens.slice();
  let changed = true;
  while (changed) {
    changed = false;
    for (const phrase of PREFIX_PHRASES) {
      if (
        phrase.length < out.length &&
        phrase.every((token, index) => out[index] === token)
      ) {
        out = out.slice(phrase.length);
        changed = true;
        break;
      }
    }
  }
  return out;
}

function stripSizes(tokens) {
  const out = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    const next = tokens[index + 1];
    if (/^\d+([.,]\d+)?$/.test(token) && next && UNIT_TOKENS.has(next)) {
      index += 1;
      continue;
    }
    out.push(token);
  }
  return out.length > 0 ? out : tokens;
}

function keyInfo(value) {
  const raw = tokensOf(value);
  const noPrefix = stripPrefixes(raw);
  const stripped = stripSizes(noPrefix);
  return {
    raw,
    noPrefix,
    stripped,
    keys: {
      raw: raw.join(" "),
      noPrefix: noPrefix.join(" "),
      stripped: stripped.join(" "),
      rawCompact: raw.join(""),
      noPrefixCompact: noPrefix.join(""),
      strippedCompact: stripped.join(""),
    },
  };
}

function levenshtein(left, right) {
  if (left === right) return 0;
  const a = [...left];
  const b = [...right];
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(
        current[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] + cost,
      );
    }
    previous = current;
  }
  return previous[b.length];
}

function isOneLiter(entry) {
  const tokens = entry.info.raw;
  return tokens.some(
    (token, index) =>
      token === "1" && (tokens[index + 1] === "liter" || tokens[index + 1] === "l"),
  );
}

function hasSizeTokens(entry) {
  const tokens = entry.info.raw;
  return tokens.some(
    (token, index) =>
      /^\d+([.,]\d+)?$/.test(token) &&
      UNIT_TOKENS.has(tokens[index + 1] ?? ""),
  );
}

function preferredSizeMatch(matches) {
  const oneLiter = matches.filter(isOneLiter);
  if (oneLiter.length === 1) return oneLiter[0];
  const generic = matches.filter((entry) => !hasSizeTokens(entry));
  if (generic.length === 1) return generic[0];
  return null;
}

function fuzzyScore(product, file) {
  const a = product.stripped;
  const b = file.stripped;
  const setA = new Set(a);
  const setB = new Set(b);
  let intersection = 0;
  for (const token of setA) if (setB.has(token)) intersection += 1;
  const dice = (2 * intersection) / Math.max(1, a.length + b.length);
  const containment = intersection / Math.max(1, Math.min(a.length, b.length));
  const extra = Math.max(a.length, b.length) - intersection;
  const containmentScore = containment === 1 ? 0.9 - 0.02 * extra : 0;
  const compactA = a.join("");
  const compactB = b.join("");
  const maxLength = Math.max(compactA.length, compactB.length);
  const lengthGap = Math.abs(compactA.length - compactB.length);
  const charScore =
    maxLength >= 4 && lengthGap <= 4
      ? (1 - levenshtein(compactA, compactB) / maxLength) * 0.92
      : 0;
  return Math.max(dice, containmentScore, charScore);
}

function readCellText(cell) {
  const value = cell.value;
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return String(value);
  if (typeof value === "object") {
    if (Array.isArray(value.richText))
      return value.richText.map((part) => part.text).join("").trim();
    if (typeof value.text === "string") return value.text.trim();
    if (Array.isArray(value)) return value.map(readCellText).join(" ").trim();
  }
  return String(value).trim();
}

async function loadExcelNames() {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(EXCEL_PATH);
  const sheet = workbook.getWorksheet("Daftar Barang");
  if (!sheet) throw new Error("Sheet 'Daftar Barang' tidak ditemukan.");
  const names = [];
  for (let row = 3; row <= sheet.rowCount; row += 1) {
    const name = readCellText(sheet.getRow(row).getCell(1));
    if (name) names.push(name);
  }
  return names;
}

function addToIndex(map, key, file) {
  if (!key) return;
  const list = map.get(key) ?? [];
  list.push(file);
  map.set(key, list);
}

await loadEnvironment();
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl)
  throw new Error("DATABASE_URL belum diatur. Jalankan npm run setup.");

const pool = new Pool({ connectionString: databaseUrl, max: 1 });
try {
  const productRows = (
    await pool.query("SELECT id, sku, name, image_url FROM products")
  ).rows;
  const productByName = new Map();
  for (const product of productRows)
    productByName.set(tokensOf(product.name).join(" "), product);

  const names = await loadExcelNames();
  const files = (await readdir(PHOTO_DIR))
    .filter((file) => PHOTO_EXT.test(file))
    .sort();
  const fileInfos = files.map((file) => ({
    file,
    base: file.replace(PHOTO_EXT, ""),
    info: keyInfo(file.replace(PHOTO_EXT, "")),
  }));

  const indexes = {
    raw: new Map(),
    noPrefix: new Map(),
    stripped: new Map(),
    rawCompact: new Map(),
    noPrefixCompact: new Map(),
    strippedCompact: new Map(),
    alias: new Map(),
  };
  for (const entry of fileInfos) {
    addToIndex(indexes.raw, entry.info.keys.raw, entry);
    addToIndex(indexes.noPrefix, entry.info.keys.noPrefix, entry);
    addToIndex(indexes.stripped, entry.info.keys.stripped, entry);
    addToIndex(indexes.rawCompact, entry.info.keys.rawCompact, entry);
    addToIndex(indexes.noPrefixCompact, entry.info.keys.noPrefixCompact, entry);
    addToIndex(indexes.strippedCompact, entry.info.keys.strippedCompact, entry);
    addToIndex(indexes.alias, tokensOf(entry.base).join(" "), entry);
  }

  const results = [];
  const usedFiles = new Set();
  const productKeys = new Set();

  for (const name of names) {
    const info = keyInfo(name);
    const product = productByName.get(info.raw.join(" "));
    const record = {
      name,
      sku: product?.sku ?? null,
      productId: product?.id ?? null,
      currentImage: product?.image_url ?? null,
      file: null,
      mode: "unmatched",
      score: 0,
      candidate: null,
      alternatives: [],
    };

    if (!product) {
      results.push(record);
      continue;
    }

    const aliasName = tokensOf(info.keys.raw).join(" ");
    const aliasFile = ALIASES.get(aliasName)
      ? indexes.alias.get(tokensOf(ALIASES.get(aliasName)).join(" "))
      : null;
    if (aliasFile?.length === 1) {
      record.file = aliasFile[0].file;
      record.mode = "alias";
      record.score = 1;
    } else {
      const tiers = [
        ["exact", indexes.raw, info.keys.raw],
        ["prefix", indexes.noPrefix, info.keys.noPrefix],
        ["size-stripped", indexes.stripped, info.keys.stripped],
        ["compact", indexes.rawCompact, info.keys.rawCompact],
        ["prefix-compact", indexes.noPrefixCompact, info.keys.noPrefixCompact],
        [
          "size-stripped-compact",
          indexes.strippedCompact,
          info.keys.strippedCompact,
        ],
      ];
      for (const [mode, index, key] of tiers) {
        const matches = key ? index.get(key) ?? [] : [];
        if (matches.length === 1) {
          record.file = matches[0].file;
          record.mode = mode;
          record.score = 1;
          break;
        }
        if (matches.length > 1) {
          const preferred = preferredSizeMatch(matches);
          record.alternatives = matches.map((entry) => entry.file);
          if (preferred) {
            record.file = preferred.file;
            record.mode = `${mode}-preferred`;
            record.score = 1;
          } else {
            record.mode = "review";
            record.score = 1;
          }
          break;
        }
      }

      if (!record.file && record.mode !== "review") {
        const scored = fileInfos
          .map((entry) => ({
            file: entry.file,
            score: fuzzyScore(info, entry.info),
          }))
          .sort((left, right) => right.score - left.score);
        const best = scored[0];
        const second = scored[1];
        const bestEntry = best
          ? fileInfos.find((entry) => entry.file === best.file)
          : null;
        let numericExtras = false;
        if (bestEntry) {
          const left = info.stripped;
          const right = bestEntry.info.stripped;
          const smaller = left.length <= right.length ? left : right;
          const larger = left.length <= right.length ? right : left;
          const subset = smaller.every((token) => larger.includes(token));
          const extras = larger.filter((token) => !smaller.includes(token));
          numericExtras =
            subset &&
            extras.length > 0 &&
            extras.every((token) => /^\d+$/.test(token));
        }
        if (best && (best.score >= 0.9 || numericExtras)) {
          const ambiguous =
            second && second.score >= 0.8 && best.score - second.score < 0.08;
          record.file = best.file;
          record.score = Number(best.score.toFixed(3));
          record.mode = ambiguous ? "review" : "fuzzy";
          record.alternatives = scored
            .slice(0, 4)
            .filter((entry) => entry.score >= 0.7)
            .map((entry) => `${entry.file} (${entry.score.toFixed(3)})`);
        } else if (best && best.score >= 0.75) {
          record.file = best.file;
          record.score = Number(best.score.toFixed(3));
          record.mode = "review";
          record.alternatives = scored
            .slice(0, 4)
            .filter((entry) => entry.score >= 0.7)
            .map((entry) => `${entry.file} (${entry.score.toFixed(3)})`);
        }
      }
    }

    if (record.file) usedFiles.add(record.file);
    productKeys.add(info.raw.join(" "));
    results.push(record);
  }

  const review = results.filter((row) => row.mode === "review");
  const unmatched = results.filter((row) => row.mode === "unmatched");
  const auto = results.filter(
    (row) => row.mode !== "review" && row.mode !== "unmatched",
  );
  const unused = fileInfos
    .filter((entry) => !usedFiles.has(entry.file))
    .map((entry) => entry.file);

  const report = {
    generatedAt: new Date().toISOString(),
    excelPath: EXCEL_PATH,
    photoDir: PHOTO_DIR,
    counts: {
      products: names.length,
      files: files.length,
      auto: auto.length,
      review: review.length,
      unmatched: unmatched.length,
      unused: unused.length,
      dbProducts: productRows.length,
    },
    auto: auto.map((row) => ({
      name: row.name,
      sku: row.sku,
      file: row.file,
      mode: row.mode,
      score: row.score,
      currentImage: row.currentImage,
    })),
    review: review.map((row) => ({
      name: row.name,
      sku: row.sku,
      file: row.file,
      score: row.score,
      alternatives: row.alternatives,
      currentImage: row.currentImage,
    })),
    unmatched: unmatched.map((row) => ({
      name: row.name,
      sku: row.sku,
      currentImage: row.currentImage,
    })),
    unused,
  };

  await mkdir(BACKUP_DIR, { recursive: true });
  await writeFile(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);

  console.log(`Laporan: ${REPORT_PATH}`);
  console.log(
    `Produk ${names.length} | file ${files.length} | auto ${auto.length} | review ${review.length} | tanpa foto ${unmatched.length} | foto sisa ${unused.length}`,
  );
  if (review.length) {
    console.log("Perlu review:");
    for (const row of review)
      console.log(
        `  - ${row.sku ?? "?"} ${row.name} -> ${row.file ?? "(banyak kandidat)"} [${row.score}]`,
      );
  }
  if (unmatched.length) {
    console.log("Tanpa foto baru (foto lama dipertahankan):");
    for (const row of unmatched) console.log(`  - ${row.sku ?? "?"} ${row.name}`);
  }

  if (!APPLY) {
    console.log("Mode dry-run. Jalankan dengan --apply untuk menulis gambar.");
    process.exit(0);
  }

  await mkdir(OUTPUT_DIR, { recursive: true });
  let stokAvailable = true;
  try {
    await mkdir(STOK_OUTPUT_DIR, { recursive: true });
  } catch {
    stokAvailable = false;
    console.warn(`Folder stok tidak tersedia: ${STOK_OUTPUT_DIR}`);
  }

  const manifest = [];
  let processed = 0;
  let failed = 0;
  for (const row of auto.slice(0, Number.isFinite(LIMIT) ? LIMIT : undefined)) {
    if (!row.sku) {
      failed += 1;
      console.warn(`SKIP ${row.name}: tidak ada SKU di database.`);
      continue;
    }
    try {
      const source = join(PHOTO_DIR, row.file);
      const input = await readFile(source);
      const output = await sharp(input)
        .rotate()
        .resize(600, 600, { fit: "cover", position: "attention" })
        .webp({ quality: 82 })
        .toBuffer();
      const fileName = `${row.sku}.webp`;
      await writeFile(join(OUTPUT_DIR, fileName), output);
      if (stokAvailable) await writeFile(join(STOK_OUTPUT_DIR, fileName), output);
      const imageUrl = `/products/${fileName}`;
      await pool.query(
        "UPDATE products SET image_url = $1 WHERE id = $2",
        [imageUrl, row.productId],
      );
      manifest.push({ sku: row.sku, name: row.name, file: fileName });
      processed += 1;
    } catch (error) {
      failed += 1;
      console.warn(`GAGAL ${row.sku} ${row.name}: ${error.message}`);
    }
  }

  await writeFile(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);

  if (PRUNE) {
    const referenced = new Set(
      (
        await pool.query(
          "SELECT image_url FROM products WHERE image_url IS NOT NULL AND image_url <> ''",
        )
      ).rows.map((row) => row.image_url),
    );
    let removed = 0;
    for (const file of await readdir(OUTPUT_DIR)) {
      if (referenced.has(`/products/${file}`)) continue;
      await unlink(join(OUTPUT_DIR, file)).catch(() => {});
      removed += 1;
    }
    console.log(`File lama tidak terpakai dihapus: ${removed}.`);
  }

  console.log(
    `Selesai: ${processed} gambar diproses, ${failed} gagal. Manifest: ${MANIFEST_PATH}`,
  );
} finally {
  await pool.end();
}
