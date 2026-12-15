import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Pool } from "pg";
import { expect, test, type APIRequestContext } from "@playwright/test";

const origin = "http://localhost:3101";
const headers = { Origin: origin };
const mockBase = "http://127.0.0.1:3102";
const mockHeaders = { Authorization: "Bearer e2e-stock-key-123456" };

async function signUp(client: APIRequestContext) {
  const data = {
    name: "Cetak Struk",
    email: `cetak-${randomUUID()}@example.com`,
    password: "Cetak-test-password-123!",
  };
  let response = await client.post("/api/auth/sign-up/email", {
    headers,
    data,
  });
  if (response.status() === 429) {
    const seconds = Number(response.headers()["retry-after"] || 10);
    await delay((seconds + 0.1) * 1000);
    response = await client.post("/api/auth/sign-up/email", { headers, data });
  }
  expect(response.status()).toBe(200);
  return data;
}

async function seedStoreAndSale(invoice: string) {
  const pool = new Pool({
    connectionString: process.env.STARTER_TEST_DATABASE_URL,
    max: 1,
  });
  const storeId = randomUUID();
  const productId = randomUUID();
  const saleId = randomUUID();
  const inventoryStoreId = randomUUID();
  const inventoryProductId = randomUUID();
  try {
    await pool.query(
      "INSERT INTO stores (id, name, slug, category) VALUES ($1,$2,$3,$4)",
      [storeId, "Toko Cetak Uji", `cetak-${randomUUID().slice(0, 8)}`, "pupuk"],
    );
    await pool.query(
      `INSERT INTO products
        (id, store_id, sku, name, unit, sell_price, buy_price, stock_current, stock_min)
       VALUES ($1,$2,$3,$4,'pcs',10000,0,20,2)`,
      [productId, storeId, `CET-${randomUUID().slice(0, 8)}`, "Barang Cetak"],
    );
    await pool.query(
      `INSERT INTO inventory_store_links
        (store_id, inventory_store_id, inventory_store_code, inventory_store_name)
       VALUES ($1,$2,$3,$4)`,
      [storeId, inventoryStoreId, "PRT", "Stok Cetak"],
    );
    await pool.query(
      `INSERT INTO inventory_product_links
        (product_id, inventory_product_id, inventory_store_id, inventory_sku,
         inventory_name, inventory_unit, conversion_factor, available_stock, available_min_stock)
       VALUES ($1,$2,$3,$4,$5,'pcs',1,20,2)`,
      [
        productId,
        inventoryProductId,
        inventoryStoreId,
        "CET-MOCK-001",
        "Barang Cetak",
      ],
    );
    await pool.query(
      `INSERT INTO sales
        (id, store_id, invoice_number, total_amount, payment_method, amount_paid, change_amount, status, sale_date)
       VALUES ($1,$2,$3,10000,'cash',20000,10000,'paid',now())`,
      [saleId, storeId, invoice],
    );
    await pool.query(
      `INSERT INTO sale_items
        (id, sale_id, product_id, qty, sell_price, subtotal, product_name, unit)
       VALUES ($1,$2,$3,1,10000,10000,'Barang Cetak','pcs')`,
      [randomUUID(), saleId, productId],
    );
  } finally {
    await pool.end();
  }
  return { storeId, productId, inventoryStoreId, inventoryProductId };
}

async function resetMock(
  request: APIRequestContext,
  seed: Awaited<ReturnType<typeof seedStoreAndSale>>,
) {
  const response = await request.post(`${mockBase}/__reset`, {
    headers: mockHeaders,
    data: {
      stores: [
        {
          id: seed.inventoryStoreId,
          name: "Stok Cetak",
          code: "PRT",
          isActive: true,
        },
      ],
      products: [
        {
          id: seed.inventoryProductId,
          storeId: seed.inventoryStoreId,
          name: "Barang Cetak",
          sku: "CET-MOCK-001",
          unit: "pcs",
          sellingPrice: 10000,
          currentStock: 20,
          minStock: 2,
          isActive: true,
        },
      ],
    },
  });
  expect(response.status()).toBe(200);
}

async function assignStore(email: string, storeId: string) {
  const pool = new Pool({
    connectionString: process.env.STARTER_TEST_DATABASE_URL,
    max: 1,
  });
  try {
    const { rowCount } = await pool.query(
      'UPDATE "user" SET store_id = $1 WHERE email = $2',
      [storeId, email],
    );
    expect(rowCount).toBe(1);
  } finally {
    await pool.end();
  }
}

async function signIn(
  page: import("@playwright/test").Page,
  email: string,
  password: string,
) {
  await page.goto("/sign-in");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Kata sandi", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function stubPrint(page: import("@playwright/test").Page) {
  await page.addInitScript(() => {
    const target = window as Window & { __printCount?: number };
    target.__printCount = 0;
    window.print = () => {
      target.__printCount = (target.__printCount ?? 0) + 1;
    };
  });
}

test("riwayat transaksi bisa mencetak struk", async ({ browser, request }) => {
  const account = await signUp(request);
  const invoice = `INV-PRINT-RIWAYAT-${randomUUID().slice(0, 6)}`;
  const { storeId } = await seedStoreAndSale(invoice);
  await assignStore(account.email, storeId);

  const context = await browser.newContext();
  const page = await context.newPage();
  await stubPrint(page);
  await signIn(page, account.email, account.password);

  await page.goto("/riwayat");
  const row = page.getByRole("row", { name: new RegExp(invoice) });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Detail" }).click();
  await expect(page.getByRole("button", { name: "Cetak struk" })).toBeVisible();
  await expect(page.locator(".receipt-print")).toContainText(invoice);

  await page.getByRole("button", { name: "Cetak struk" }).click();
  expect(
    await page.evaluate(
      () => (window as Window & { __printCount?: number }).__printCount,
    ),
  ).toBe(1);
  await context.close();
});

test("kasir bisa mencetak struk setelah transaksi", async ({
  browser,
  request,
}) => {
  const account = await signUp(request);
  const seed = await seedStoreAndSale(
    `INV-PRINT-KASIR-${randomUUID().slice(0, 6)}`,
  );
  const { storeId, productId } = seed;
  await resetMock(request, seed);
  await assignStore(account.email, storeId);

  const context = await browser.newContext();
  await context.addInitScript(() => {
    const target = window as Window & { __printCount?: number };
    target.__printCount = 0;
    window.print = () => {
      target.__printCount = (target.__printCount ?? 0) + 1;
    };
  });
  const page = await context.newPage();
  await signIn(page, account.email, account.password);

  await page.route("**/api/sales", async (route) => {
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          invoiceNumber: "INV-CETAK-KASIR",
          saleDate: new Date().toISOString(),
          storeName: "Toko Cetak Uji",
          cashierName: account.name,
          items: [
            {
              productId,
              productName: "Barang Cetak",
              qty: 1,
              unit: "pcs",
              unitPrice: 10000,
              subtotal: 10000,
            },
          ],
          totalAmount: 10000,
          paymentMethod: "cash",
          amountPaid: 20000,
          changeAmount: 10000,
        },
      }),
    });
  });

  await page.goto("/kasir");
  await expect(page.getByText("Barang Cetak")).toBeVisible();
  await page
    .getByRole("button", { name: "Tambah", exact: true })
    .last()
    .click();
  await page.locator("#kasir-amount").fill("20000");
  await page.getByRole("button", { name: "Simpan transaksi" }).click();
  await expect(page.getByRole("button", { name: "Cetak struk" })).toBeVisible();
  await expect(page.locator(".receipt-print")).toContainText("INV-CETAK-KASIR");

  await page
    .getByRole("button", { name: /Cetak lewat dialog Windows/ })
    .click();
  expect(
    await page.evaluate(
      () => (window as Window & { __printCount?: number }).__printCount,
    ),
  ).toBe(1);
  await context.close();
});

test("kasir mencetak struk langsung ke RPP02 lewat Web Serial", async ({
  browser,
  request,
}) => {
  const account = await signUp(request);
  const seed = await seedStoreAndSale(
    `INV-PRINT-LANGSUNG-${randomUUID().slice(0, 6)}`,
  );
  const { storeId, productId } = seed;
  await resetMock(request, seed);
  await assignStore(account.email, storeId);

  const context = await browser.newContext();
  await context.addInitScript(() => {
    const target = window as Window & { __printBytes?: number[] };
    target.__printBytes = [];
    const fakePort = {
      readable: new ReadableStream(),
      writable: new WritableStream({
        write(chunk: Uint8Array) {
          target.__printBytes?.push(...Array.from(chunk));
        },
      }),
      open: async () => {},
      close: async () => {},
    };
    Object.defineProperty(navigator, "serial", {
      configurable: true,
      value: {
        getPorts: async () => [fakePort],
        requestPort: async () => fakePort,
        addEventListener: () => {},
        removeEventListener: () => {},
      },
    });
  });
  const page = await context.newPage();
  await signIn(page, account.email, account.password);

  await page.route("**/api/sales", async (route) => {
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          invoiceNumber: "INV-CETAK-LANGSUNG",
          saleDate: new Date().toISOString(),
          storeName: "Toko Cetak Uji",
          cashierName: account.name,
          items: [
            {
              productId,
              productName: "Barang Cetak",
              qty: 1,
              unit: "pcs",
              unitPrice: 10000,
              subtotal: 10000,
            },
          ],
          totalAmount: 10000,
          paymentMethod: "cash",
          amountPaid: 20000,
          changeAmount: 10000,
        },
      }),
    });
  });

  await page.goto("/kasir");
  await expect(page.getByText("Barang Cetak")).toBeVisible();
  await page
    .getByRole("button", { name: "Tambah", exact: true })
    .last()
    .click();
  await page.locator("#kasir-amount").fill("20000");
  await page.getByRole("button", { name: "Simpan transaksi" }).click();
  await expect(page.getByText("RPP02 siap")).toBeVisible();

  await page.getByRole("button", { name: "Cetak struk" }).click();
  await expect(page.getByText("Struk sudah dikirim ke RPP02.")).toBeVisible();

  const bytes = await page.evaluate(
    () => (window as Window & { __printBytes?: number[] }).__printBytes ?? [],
  );
  const text = Buffer.from(bytes).toString("latin1");
  expect(text).toContain("INV-CETAK-LANGSUNG");
  expect(text).toContain("Total");
  await context.close();
});
