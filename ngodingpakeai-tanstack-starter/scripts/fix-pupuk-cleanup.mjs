import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Pool } from "pg";
import sharp from "sharp";
import { loadEnvironment, root } from "./lib.mjs";

const DELETE_SKUS = [
  "PUP-112",
  "PUP-115",
  "PUP-117",
  "PUP-118",
  "PUP-119",
  "PUP-121",
  "PUP-122",
  "PUP-125",
  "PUP-130",
  "PUP-136",
  "PUP-160",
  "PUP-161",
  "PUP-192",
  "PUP-194",
  "PUP-195",
  "PUP-221",
];

await loadEnvironment();
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL belum diatur. Jalankan npm run setup.");

const workspace = resolve(root, "..");
const photosDir = resolve(workspace, "foto pupuk");
const publicProducts = resolve(root, "public/products");

async function makeSquare(sourceName, targetName) {
  const input = await sharp(resolve(photosDir, sourceName)).rotate().toBuffer();
  const output = await sharp(input)
    .resize(600, 600, {
      fit: "contain",
      position: "centre",
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    })
    .webp({ quality: 82 })
    .toBuffer();
  await writeFile(resolve(publicProducts, targetName), output);
}

await makeSquare("herbisida pestisida Bom-up 1 liter.jpeg", "PUP-096.webp");
await makeSquare("benih Cabe Rawit Merapi.jpeg", "PUP-151.webp");

const pool = new Pool({ connectionString: url, max: 1 });
try {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const deleted = await client.query(
      "DELETE FROM products WHERE sku = ANY($1)",
      [DELETE_SKUS],
    );
    const renamed = await client.query(
      `UPDATE products
       SET name = $1, image_url = $2, updated_at = now()
       WHERE sku = $3`,
      ["benih Cabe Rawit Merapi", "/products/PUP-151.webp", "PUP-151"],
    );
    await client.query("COMMIT");
    console.log(
      `Dihapus: ${deleted.rowCount}. Diubah: ${renamed.rowCount}. Foto diperbaiki: PUP-096, PUP-151.`,
    );
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
