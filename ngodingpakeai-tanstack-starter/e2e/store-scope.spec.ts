import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Pool } from "pg";
import { expect, test, type APIRequestContext } from "@playwright/test";

const origin = "http://localhost:3101";
const headers = { Origin: origin };

async function signUp(client: APIRequestContext, roleAdmin: boolean) {
  const data = {
    name: roleAdmin ? "Scope Owner" : "Scope Cashier",
    email: `scope-${randomUUID()}@example.com`,
    password: "Scope-test-password-123!",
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
  return data;
}

async function setRole(email: string, role: string) {
  const pool = new Pool({
    connectionString: process.env.STARTER_TEST_DATABASE_URL,
    max: 1,
  });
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

async function seedStore(name: string, invoice: string) {
  const pool = new Pool({
    connectionString: process.env.STARTER_TEST_DATABASE_URL,
    max: 1,
  });
  const storeId = randomUUID();
  const productId = randomUUID();
  const saleId = randomUUID();
  const suffix = randomUUID().slice(0, 8);
  try {
    await pool.query(
      "INSERT INTO stores (id, name, slug, category) VALUES ($1,$2,$3,$4)",
      [storeId, name, `scope-${suffix}`, "pupuk"],
    );
    await pool.query(
      `INSERT INTO products
        (id, store_id, sku, name, unit, sell_price, buy_price, stock_current, stock_min)
       VALUES ($1,$2,$3,$4,$5,1000,800,50,5)`,
      [productId, storeId, `SCOPE-${suffix}`, `Barang ${name}`, "pcs"],
    );
    await pool.query(
      `INSERT INTO sales
        (id, store_id, invoice_number, total_amount, payment_method, amount_paid, change_amount, status, sale_date)
       VALUES ($1,$2,$3,1000,'cash',1000,0,'paid',now())`,
      [saleId, storeId, invoice],
    );
    await pool.query(
      `INSERT INTO sale_items
        (id, sale_id, product_id, qty, sell_price, subtotal, product_name, unit)
       VALUES ($1,$2,$3,1,1000,1000,$4,'pcs')`,
      [randomUUID(), saleId, productId, `Barang ${name}`],
    );
  } finally {
    await pool.end();
  }
  return { storeId, productId };
}

test("a cashier only sees the assigned store and cannot sell for another store", async ({
  browser,
  request,
}) => {
  const own = await seedStore("Toko A Uji", "INV-SCOPE-A");
  const other = await seedStore("Toko B Uji", "INV-SCOPE-B");

  const owner = await signUp(request, true);
  await setRole(owner.email, "admin");

  const cashier = {
    name: "Scope Cashier",
    email: `scope-cashier-${randomUUID()}@example.com`,
    password: "Scope-test-password-123!",
  };
  const created = await request.post("/api/admin/users", {
    headers,
    data: {
      name: cashier.name,
      email: cashier.email,
      password: cashier.password,
      role: "user",
      storeId: own.storeId,
    },
  });
  expect(created.status()).toBe(201);

  const context = await browser.newContext();
  const signedIn = await context.request.post("/api/auth/sign-in/email", {
    headers,
    data: { email: cashier.email, password: cashier.password },
  });
  expect(signedIn.status()).toBe(200);

  const forbidden = await context.request.post("/api/sales", {
    headers,
    data: {
      requestId: randomUUID(),
      storeId: other.storeId,
      paymentMethod: "cash",
      amountPaid: 1000,
      items: [{ productId: other.productId, qty: 1 }],
    },
  });
  expect(forbidden.status()).toBe(403);
  expect((await forbidden.json()).error.code).toBe("FORBIDDEN_STORE");

  const orders = await context.request.get("/api/orders", { headers });
  expect(orders.status()).toBe(200);
  expect(Array.isArray((await orders.json()).data)).toBe(true);

  const page = await context.newPage();
  await page.goto("/riwayat");
  await expect(page.getByText("INV-SCOPE-A")).toBeVisible();
  await expect(page.getByText("INV-SCOPE-B")).toHaveCount(0);
  await context.close();
});
