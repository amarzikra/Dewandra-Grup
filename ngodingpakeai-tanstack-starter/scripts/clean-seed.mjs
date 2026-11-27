import { Pool } from "pg";
import { loadEnvironment } from "./lib.mjs";

await loadEnvironment();
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL belum diatur. Jalankan npm run setup.");

const pool = new Pool({ connectionString: url, max: 1 });
try {
  const steps = [
    [
      "tautan produk",
      "DELETE FROM inventory_product_links WHERE product_id::text LIKE '10000000-%'",
    ],
    [
      "mutasi stok",
      "DELETE FROM stock_movements WHERE product_id::text LIKE '10000000-%' OR id::text LIKE '70000000-%' OR id::text LIKE '70000001-%'",
    ],
    [
      "rincian penjualan",
      "DELETE FROM sale_items WHERE product_id::text LIKE '10000000-%' OR id::text LIKE '50000000-%'",
    ],
    [
      "rincian pembelian",
      "DELETE FROM purchase_items WHERE product_id::text LIKE '10000000-%' OR id::text LIKE '60000000-%'",
    ],
    ["penjualan contoh", "DELETE FROM sales WHERE id::text LIKE '30000000-%'"],
    [
      "pembelian contoh",
      "DELETE FROM purchases WHERE id::text LIKE '40000000-%'",
    ],
    ["produk contoh", "DELETE FROM products WHERE id::text LIKE '10000000-%'"],
  ];

  for (const [label, sql] of steps) {
    const result = await pool.query(sql);
    console.log(`${label}: ${result.rowCount} dihapus`);
  }

  const { rows } = await pool.query(
    "SELECT count(*)::int AS count FROM products",
  );
  console.log(`Bersih. Total barang tersisa: ${rows[0].count}.`);
} finally {
  await pool.end();
}
