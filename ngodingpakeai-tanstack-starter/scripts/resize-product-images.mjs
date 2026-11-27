import { readdir, readFile, unlink, writeFile } from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";
import { Pool } from "pg";
import sharp from "sharp";
import { loadEnvironment, root } from "./lib.mjs";

const SIZE = 600;
const QUALITY = 82;

await loadEnvironment();
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL belum diatur. Jalankan npm run setup.");

const pool = new Pool({ connectionString: url, max: 1 });
try {
  const { rows } = await pool.query(
    "SELECT id, image_url FROM products WHERE image_url IS NOT NULL AND image_url <> ''",
  );
  let resized = 0;
  let skipped = 0;
  let before = 0;
  let after = 0;

  for (const row of rows) {
    const source = resolve(root, "public", row.image_url.replace(/^\//, ""));
    let input;
    try {
      input = await readFile(source);
    } catch {
      skipped += 1;
      continue;
    }
    before += input.length;

    const output = await sharp(input)
      .rotate()
      .resize(SIZE, SIZE, { fit: "cover", position: "attention" })
      .webp({ quality: QUALITY })
      .toBuffer();

    const target = join(
      resolve(root, "public/products"),
      `${basename(source, extname(source))}.webp`,
    );
    await writeFile(target, output);
    if (target !== source) await unlink(source).catch(() => {});
    after += output.length;

    const nextUrl = `/products/${basename(target)}`;
    if (nextUrl !== row.image_url) {
      await pool.query("UPDATE products SET image_url = $1 WHERE id = $2", [
        nextUrl,
        row.id,
      ]);
    }
    resized += 1;
  }

  console.log(
    `Foto diseragamkan: ${resized} diproses, ${skipped} dilewati (file tidak ada).`,
  );
  console.log(
    `Ukuran total: ${(before / 1024 / 1024).toFixed(2)} MB -> ${(after / 1024 / 1024).toFixed(2)} MB.`,
  );

  const referenced = new Set(
    (
      await pool.query(
        "SELECT image_url FROM products WHERE image_url IS NOT NULL AND image_url <> ''",
      )
    ).rows.map((row) => row.image_url),
  );
  const directory = resolve(root, "public/products");
  let orphaned = 0;
  for (const file of await readdir(directory)) {
    if (referenced.has(`/products/${file}`)) continue;
    await unlink(join(directory, file)).catch(() => {});
    orphaned += 1;
  }
  console.log(`File tidak terpakai dihapus: ${orphaned}.`);
} finally {
  await pool.end();
}
