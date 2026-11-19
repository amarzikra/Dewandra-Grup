import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";

import {
  normalizeUnit,
  suggestConversionFactor,
  suggestInventoryProduct,
  suggestInventoryStoreCode,
  toProductUnits,
  toStockQuantity,
  toStockUnits,
  unitConversionError,
} from "../src/lib/inventory-rules.ts";

test("inventory rules map stores, units, and conversions", () => {
  assert.equal(suggestInventoryStoreCode("pupuk"), "PPK");
  assert.equal(suggestInventoryStoreCode("bangunan", "central-jaya"), "BGN");
  assert.equal(suggestInventoryStoreCode("tidak-ada"), null);

  assert.equal(normalizeUnit("karung"), "sak");
  assert.equal(normalizeUnit("kaleng"), "pail");
  assert.equal(normalizeUnit("PCS"), "pcs");

  assert.equal(
    suggestConversionFactor({
      productUnit: "meter",
      inventoryUnit: "roll",
      inventoryName: "Kabel NYM 2x1.5 mm 50 m",
    }),
    50,
  );
  assert.equal(
    suggestConversionFactor({
      productUnit: "meter",
      inventoryUnit: "roll",
      inventoryName: "Kabel NYM 2x1.5 mm",
    }),
    null,
  );

  assert.equal(unitConversionError("karung", "sak", undefined), null);
  assert.equal(
    unitConversionError("karung", "sak", 2),
    "Satuan sama, faktor konversi harus 1.",
  );
  assert.match(
    unitConversionError("meter", "roll", undefined),
    /faktor konversi/,
  );
  assert.match(unitConversionError("meter", "roll", 1), /faktor konversi/);
  assert.equal(unitConversionError("meter", "roll", 50), null);

  assert.equal(toProductUnits(6, 50), 300);
  assert.equal(toStockUnits(100, 50), 2);
  assert.equal(toStockQuantity(101, 50), 2.02);
  assert.equal(toStockQuantity(1, 1000), 0);
  assert.equal(toProductUnits(Number.NaN, 50), 0);
  assert.equal(toStockUnits(2, 0), 0);
});

test("product suggestions respect size, SKU, and unit boundaries", () => {
  const urea = suggestInventoryProduct({
    name: "Pupuk Urea 50 kg",
    sku: "PUP-001",
    unit: "karung",
    candidates: [
      {
        id: randomUUID(),
        name: "Pupuk NPK Phonska 50 kg",
        sku: "PPK-002",
        unit: "sak",
      },
      {
        id: randomUUID(),
        name: "Pupuk Urea 50 kg",
        sku: "PPK-001",
        unit: "sak",
      },
    ],
  });
  assert.ok(urea);
  assert.equal(urea.reason, "SKU dan nama mirip");
  assert.equal(urea.score, 1);
  assert.equal(urea.conversionFactor, 1);

  const differentSize = suggestInventoryProduct({
    name: "Pupuk NPK 25 kg",
    sku: "PUP-002",
    unit: "karung",
    candidates: [
      {
        id: randomUUID(),
        name: "Pupuk NPK Phonska 50 kg",
        sku: "PPK-002",
        unit: "sak",
      },
    ],
  });
  assert.equal(differentSize, null);

  const cable = suggestInventoryProduct({
    name: "Kabel NYM 2x1,5 mm",
    sku: "LSK-002",
    unit: "meter",
    candidates: [
      {
        id: randomUUID(),
        name: "Kabel NYM 2x1.5 mm 50 m",
        sku: "LSK-002",
        unit: "roll",
      },
    ],
  });
  assert.ok(cable);
  assert.equal(cable.conversionFactor, 50);
});

test("inventory links reject duplicates and cascade with their owner rows", async () => {
  const url = process.env.STARTER_TEST_DATABASE_URL;
  assert.ok(
    url && process.env.STARTER_TEST_RUN?.startsWith("starter-pg-test-"),
    "Run npm test to create an isolated database.",
  );
  const db = new Pool({
    connectionString: url,
    max: 1,
    connectionTimeoutMillis: 5000,
  });
  const storeId = randomUUID();
  const otherStoreId = randomUUID();
  const productId = randomUUID();
  const otherProductId = randomUUID();
  const inventoryStoreId = randomUUID();
  const inventoryProductId = randomUUID();
  const slug = `test-${randomUUID().slice(0, 8)}`;

  try {
    await db.query(
      "INSERT INTO stores (id, name, slug, category) VALUES ($1, $2, $3, $4)",
      [storeId, "Test Store", slug, "pupuk"],
    );
    await db.query(
      `INSERT INTO products
        (id, store_id, sku, name, unit, sell_price, buy_price, stock_current, stock_min)
       VALUES ($1, $2, $3, $4, $5, 1000, 800, 10, 2)`,
      [productId, storeId, "TST-001", "Test Product", "karung"],
    );
    await db.query(
      `INSERT INTO products
        (id, store_id, sku, name, unit, sell_price, buy_price, stock_current, stock_min)
       VALUES ($1, $2, $3, $4, $5, 1000, 800, 10, 2)`,
      [otherProductId, storeId, "TST-002", "Other Product", "karung"],
    );
    await db.query(
      "INSERT INTO stores (id, name, slug, category) VALUES ($1, $2, $3, $4)",
      [otherStoreId, "Other Store", `${slug}-2`, "pupuk"],
    );
    await db.query(
      `INSERT INTO inventory_store_links
        (store_id, inventory_store_id, inventory_store_code, inventory_store_name)
       VALUES ($1, $2, $3, $4)`,
      [storeId, inventoryStoreId, "PPK", "Stok Pupuk"],
    );
    await db.query(
      `INSERT INTO inventory_product_links
        (product_id, inventory_product_id, inventory_store_id, inventory_sku,
         inventory_name, inventory_unit, conversion_factor, available_stock,
         available_min_stock)
       VALUES ($1, $2, $3, $4, $5, $6, 1, 10, 2)`,
      [
        productId,
        inventoryProductId,
        inventoryStoreId,
        "PPK-001",
        "Test",
        "sak",
      ],
    );

    await assert.rejects(
      db.query(
        `INSERT INTO inventory_product_links
          (product_id, inventory_product_id, inventory_store_id, inventory_sku,
           inventory_name, inventory_unit, conversion_factor)
         VALUES ($1, $2, $3, $4, $5, $6, 1)`,
        [
          otherProductId,
          inventoryProductId,
          inventoryStoreId,
          "PPK-002",
          "Duplicate inventory",
          "sak",
        ],
      ),
      { code: "23505" },
    );
    await assert.rejects(
      db.query(
        `INSERT INTO inventory_store_links
          (store_id, inventory_store_id, inventory_store_code, inventory_store_name)
         VALUES ($1, $2, $3, $4)`,
        [otherStoreId, inventoryStoreId, "PPK", "Duplicate store"],
      ),
      { code: "23505" },
    );
    await assert.rejects(
      db.query(
        `INSERT INTO inventory_product_links
          (product_id, inventory_product_id, inventory_store_id, inventory_sku,
           inventory_name, inventory_unit, conversion_factor)
         VALUES ($1, $2, $3, $4, $5, $6, 1)`,
        [
          productId,
          randomUUID(),
          inventoryStoreId,
          "PPK-003",
          "Duplicate product",
          "sak",
        ],
      ),
      { code: "23505" },
    );

    await db.query("DELETE FROM products WHERE id = $1", [productId]);
    const links = await db.query(
      "SELECT count(*)::int AS count FROM inventory_product_links WHERE product_id = $1",
      [productId],
    );
    assert.equal(links.rows[0].count, 0);

    await db.query("DELETE FROM stores WHERE id = $1", [storeId]);
    const storeLinks = await db.query(
      "SELECT count(*)::int AS count FROM inventory_store_links WHERE store_id = $1",
      [storeId],
    );
    assert.equal(storeLinks.rows[0].count, 0);
    await db.query("DELETE FROM stores WHERE id = $1", [otherStoreId]);
  } finally {
    await db.end();
  }
});
