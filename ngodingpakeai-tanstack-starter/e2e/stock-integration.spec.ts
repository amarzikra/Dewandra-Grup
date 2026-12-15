import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Pool } from "pg";
import { expect, test, type APIRequestContext } from "@playwright/test";

const origin = "http://localhost:3101";
const headers = { Origin: origin };
const mockBase = "http://127.0.0.1:3102";
const stockHeaders = { Authorization: "Bearer e2e-stock-key-123456" };
const unitPrice = 1500;

async function signUp(client: APIRequestContext) {
  const data = {
    name: "Integrasi Stok",
    email: `stok-${randomUUID()}@example.com`,
    password: "Stok-test-password-123!",
  };
  let response = await client.post("/api/auth/sign-up/email", {
    headers,
    data,
  });
  if (response.status() === 429) {
    const seconds = Number(response.headers()["retry-after"] || 10);
    expect(Number.isFinite(seconds) && seconds >= 0 && seconds <= 10).toBe(
      true,
    );
    await delay((seconds + 0.1) * 1000);
    response = await client.post("/api/auth/sign-up/email", { headers, data });
  }
  expect(response.status()).toBe(200);
  return data.email;
}

async function setRole(email: string, role: string) {
  const pool = await testPool();
  try {
    const { rowCount } = await pool.query(
      'UPDATE "user" SET role = $1 WHERE email = $2',
      [role, email],
    );
    expect(rowCount).toBe(1);
  } finally {
    await pool.end();
  }
}

async function testPool() {
  return new Pool({
    connectionString: process.env.STARTER_TEST_DATABASE_URL,
    max: 1,
  });
}

async function seedCatalog() {
  const pool = await testPool();
  const storeId = randomUUID();
  const productId = randomUUID();
  const inventoryStoreId = randomUUID();
  const inventoryProductId = randomUUID();
  const suffix = randomUUID().slice(0, 8);
  try {
    await pool.query(
      "INSERT INTO stores (id, name, slug, category) VALUES ($1, $2, $3, $4)",
      [storeId, "Toko Uji", `uji-${suffix}`, "pupuk"],
    );
    await pool.query(
      `INSERT INTO products
        (id, store_id, sku, name, unit, sell_price, buy_price, stock_current, stock_min)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        productId,
        storeId,
        "UJI-001",
        "Barang Uji",
        "pcs",
        unitPrice,
        1000,
        100,
        5,
      ],
    );
    await pool.query(
      `INSERT INTO inventory_store_links
        (store_id, inventory_store_id, inventory_store_code, inventory_store_name)
       VALUES ($1, $2, $3, $4)`,
      [storeId, inventoryStoreId, "TST", "Stok Uji"],
    );
    await pool.query(
      `INSERT INTO inventory_product_links
        (product_id, inventory_product_id, inventory_store_id, inventory_sku,
         inventory_name, inventory_unit, conversion_factor, available_stock,
         available_min_stock)
       VALUES ($1, $2, $3, $4, $5, $6, 1, 20, 2)`,
      [
        productId,
        inventoryProductId,
        inventoryStoreId,
        "MOCK-001",
        "Barang Uji",
        "pcs",
      ],
    );
  } finally {
    await pool.end();
  }
  return { storeId, productId, inventoryStoreId, inventoryProductId };
}

async function resetMock(
  request: APIRequestContext,
  seed: Awaited<ReturnType<typeof seedCatalog>>,
) {
  const response = await request.post(`${mockBase}/__reset`, {
    data: {
      stores: [
        {
          id: seed.inventoryStoreId,
          name: "Stok Uji",
          code: "TST",
          isActive: true,
        },
      ],
      products: [
        {
          id: seed.inventoryProductId,
          storeId: seed.inventoryStoreId,
          name: "Barang Uji",
          sku: "MOCK-001",
          unit: "pcs",
          sellingPrice: unitPrice,
          currentStock: 20,
          minStock: 2,
          isActive: true,
        },
      ],
    },
  });
  expect(response.status()).toBe(200);
}

async function readStock(request: APIRequestContext, ids: string[]) {
  const response = await request.get(
    `${mockBase}/api/integration/stock?ids=${ids.join(",")}`,
    { headers: stockHeaders },
  );
  expect(response.status()).toBe(200);
  const rows = (await response.json()).data as {
    id: string;
    currentStock: number;
  }[];
  return Object.fromEntries(rows.map((row) => [row.id, row.currentStock]));
}

test("pesanan online memotong dan mengembalikan stok tepat sekali", async ({
  request,
}) => {
  const seed = await seedCatalog();
  await resetMock(request, seed);
  const email = await signUp(request);
  await setRole(email, "admin");

  const created = await request.post("/api/orders", {
    headers,
    data: {
      customerName: "Pelanggan Uji",
      customerPhone: "081234567890",
      customerAddress: "",
      notes: "Uji integrasi stok",
      fulfillmentMethod: "pickup",
      paymentMethod: "cash",
      items: [{ productId: seed.productId, qty: 2 }],
    },
  });
  expect(created.status()).toBe(201);
  const order = (await created.json()).data as {
    id: string;
    orderNumber: string;
  };
  expect(order.orderNumber).toMatch(/^DG-/);
  expect(
    (await readStock(request, [seed.inventoryProductId]))[
      seed.inventoryProductId
    ],
  ).toBe(20);

  const confirmed = await request.patch(`/api/orders/${order.id}`, {
    headers,
    data: { action: "confirm-payment", reason: "" },
  });
  expect(confirmed.status()).toBe(200);
  expect((await confirmed.json()).data.status).toBe("processing");
  expect(
    (await readStock(request, [seed.inventoryProductId]))[
      seed.inventoryProductId
    ],
  ).toBe(18);

  const pool = await testPool();
  try {
    const sales = await pool.query(
      "SELECT count(*)::int AS count FROM sales WHERE order_id=$1 AND status='paid'",
      [order.id],
    );
    expect(sales.rows[0].count).toBe(1);
    const orders = await pool.query(
      `SELECT status, inventory_deduction IS NOT NULL AS has_deduction
         FROM orders WHERE id=$1`,
      [order.id],
    );
    expect(orders.rows[0].has_deduction).toBe(true);
  } finally {
    await pool.end();
  }

  const payload = {
    orderId: order.id,
    orderRef: order.orderNumber,
    note: "Retry uji",
    items: [{ productId: seed.inventoryProductId, quantity: 2 }],
  };
  const replayOut = await request.post(
    `${mockBase}/api/integration/stock/out`,
    {
      headers: stockHeaders,
      data: payload,
    },
  );
  expect(replayOut.status()).toBe(200);
  expect((await replayOut.json()).data.replayed).toBe(true);
  expect(
    (await readStock(request, [seed.inventoryProductId]))[
      seed.inventoryProductId
    ],
  ).toBe(18);

  const cancelled = await request.patch(`/api/orders/${order.id}`, {
    headers,
    data: { action: "cancel", reason: "Uji integrasi" },
  });
  expect(cancelled.status()).toBe(200);
  expect((await cancelled.json()).data.status).toBe("cancelled");
  expect(
    (await readStock(request, [seed.inventoryProductId]))[
      seed.inventoryProductId
    ],
  ).toBe(20);

  const replayReturn = await request.post(
    `${mockBase}/api/integration/stock/return`,
    { headers: stockHeaders, data: payload },
  );
  expect(replayReturn.status()).toBe(200);
  expect((await replayReturn.json()).data.replayed).toBe(true);
  expect(
    (await readStock(request, [seed.inventoryProductId]))[
      seed.inventoryProductId
    ],
  ).toBe(20);
});

test("kasir mencatat penjualan dan memotong stok secara idempoten", async ({
  request,
}) => {
  const seed = await seedCatalog();
  await resetMock(request, seed);
  const email = await signUp(request);
  await setRole(email, "admin");

  const requestId = randomUUID();
  const payload = {
    requestId,
    storeId: seed.storeId,
    paymentMethod: "transfer",
    amountPaid: unitPrice,
    items: [{ productId: seed.productId, qty: 1 }],
  };
  const created = await request.post("/api/sales", { headers, data: payload });
  expect(created.status()).toBe(201);
  const sale = (await created.json()).data as {
    id: string;
    invoiceNumber: string;
    items: unknown[];
  };
  expect(sale.id).toBe(requestId);
  expect(sale.invoiceNumber).toMatch(/^INV-/);
  expect(sale.items).toHaveLength(1);
  expect(
    (await readStock(request, [seed.inventoryProductId]))[
      seed.inventoryProductId
    ],
  ).toBe(19);

  const pool = await testPool();
  try {
    const rows = await pool.query("SELECT status FROM sales WHERE id=$1", [
      requestId,
    ]);
    expect(rows.rows[0].status).toBe("paid");
    const items = await pool.query(
      "SELECT count(*)::int AS count FROM sale_items WHERE sale_id=$1",
      [requestId],
    );
    expect(items.rows[0].count).toBe(1);
    const movements = await pool.query(
      "SELECT count(*)::int AS count FROM stock_movements WHERE reference_id=$1",
      [requestId],
    );
    expect(movements.rows[0].count).toBe(0);
  } finally {
    await pool.end();
  }

  const retry = await request.post("/api/sales", { headers, data: payload });
  expect(retry.status()).toBe(201);
  expect((await retry.json()).data.invoiceNumber).toBe(sale.invoiceNumber);
  expect(
    (await readStock(request, [seed.inventoryProductId]))[
      seed.inventoryProductId
    ],
  ).toBe(19);
});

test("kasir menyimpan diskon dan menolak diskon melebihi subtotal", async ({
  request,
}) => {
  const seed = await seedCatalog();
  await resetMock(request, seed);
  const email = await signUp(request);
  await setRole(email, "admin");

  const requestId = randomUUID();
  const discountAmount = 500;
  const payload = {
    requestId,
    storeId: seed.storeId,
    paymentMethod: "cash",
    amountPaid: unitPrice - discountAmount,
    discountAmount,
    items: [{ productId: seed.productId, qty: 1 }],
  };
  const created = await request.post("/api/sales", { headers, data: payload });
  expect(created.status()).toBe(201);
  const sale = (await created.json()).data as {
    subtotalAmount: number;
    discountAmount: number;
    totalAmount: number;
    changeAmount: number;
  };
  expect(sale.subtotalAmount).toBe(unitPrice);
  expect(sale.discountAmount).toBe(discountAmount);
  expect(sale.totalAmount).toBe(unitPrice - discountAmount);
  expect(sale.changeAmount).toBe(0);

  const pool = await testPool();
  try {
    const rows = await pool.query(
      "SELECT discount_amount::float8 AS discount, total_amount::float8 AS total FROM sales WHERE id=$1",
      [requestId],
    );
    expect(rows.rows[0].discount).toBe(discountAmount);
    expect(rows.rows[0].total).toBe(unitPrice - discountAmount);
  } finally {
    await pool.end();
  }

  const invalid = await request.post("/api/sales", {
    headers,
    data: {
      ...payload,
      requestId: randomUUID(),
      discountAmount: unitPrice,
    },
  });
  expect(invalid.status()).toBe(422);
});

test("saran tautan barang bisa diterapkan sekaligus", async ({ request }) => {
  const seed = await seedCatalog();
  await resetMock(request, seed);
  const email = await signUp(request);
  await setRole(email, "admin");

  const unlinked = await request.post("/api/admin/inventory", {
    headers,
    data: { action: "unlink-product", productId: seed.productId },
  });
  expect(unlinked.status()).toBe(200);

  const linked = await request.post("/api/admin/inventory", {
    headers,
    data: { action: "link-suggested-products" },
  });
  expect(linked.status()).toBe(200);
  expect((await linked.json()).data.linked).toBeGreaterThanOrEqual(1);

  const overview = await request.get("/api/admin/inventory", { headers });
  expect(overview.status()).toBe(200);
  const products = (await overview.json()).data.products as {
    productId: string;
    link: unknown;
  }[];
  expect(
    products.find((product) => product.productId === seed.productId)?.link,
  ).not.toBeNull();
});

test("checkout menerima QRIS statis toko", async ({ request, page }) => {
  const seed = await seedCatalog();
  await resetMock(request, seed);
  const created = await request.post("/api/orders", {
    headers,
    data: {
      customerName: "Pelanggan QRIS",
      customerPhone: "081234567890",
      customerAddress: "",
      notes: "Uji QRIS",
      fulfillmentMethod: "pickup",
      paymentMethod: "qris",
      items: [{ productId: seed.productId, qty: 1 }],
    },
  });
  expect(created.status()).toBe(201);

  await page.addInitScript(
    (item) => {
      localStorage.setItem("dewandra-cart-v1", JSON.stringify([item]));
    },
    {
      productId: seed.productId,
      storeId: seed.storeId,
      storeName: "Toko Uji",
      storeCategory: "pupuk",
      name: "Barang Uji",
      unit: "pcs",
      price: unitPrice,
      stock: 20,
      qty: 1,
    },
  );
  await page.goto("/checkout");
  const qris = page.locator('input[name="payment"][value="qris"]');
  await expect(qris).toBeVisible();
  await qris.check();
  await expect(qris).toBeChecked();
});
