import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Pool } from "pg";
import { expect, test, type APIRequestContext } from "@playwright/test";

const origin = "http://localhost:3101";
const headers = { Origin: origin };

async function signUp(client: APIRequestContext) {
  const data = {
    name: "Produk Owner",
    email: `produk-${randomUUID()}@example.com`,
    password: "Produk-test-password-123!",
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

async function makeStore() {
  const pool = new Pool({
    connectionString: process.env.STARTER_TEST_DATABASE_URL,
    max: 1,
  });
  const storeId = randomUUID();
  try {
    await pool.query(
      "INSERT INTO stores (id, name, slug, category) VALUES ($1,$2,$3,$4)",
      [
        storeId,
        "Toko Produk Uji",
        `produk-${randomUUID().slice(0, 8)}`,
        "pupuk",
      ],
    );
  } finally {
    await pool.end();
  }
  return storeId;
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

test("admin can create, update, and upload a photo for a product", async ({
  request,
}) => {
  const anonymous = await request.get("/api/admin/products", { headers });
  expect(anonymous.status()).toBe(401);

  const account = await signUp(request);
  await setRole(account.email, "admin");
  const storeId = await makeStore();

  const payload = {
    storeId,
    name: `Pupuk Uji ${randomUUID().slice(0, 6)}`,
    sku: `UJI-${randomUUID().slice(0, 8)}`,
    barcode: "",
    unit: "sak",
    sellPrice: 125000,
    buyPrice: 0,
    stockCurrent: 0,
    stockMin: 0,
    description: "Barang uji",
    imageUrl: "",
  };

  const created = await request.post("/api/admin/products", {
    headers,
    data: payload,
  });
  expect(created.status()).toBe(201);
  const productId = (await created.json()).data.id;

  const duplicate = await request.post("/api/admin/products", {
    headers,
    data: payload,
  });
  expect(duplicate.status()).toBe(409);
  expect((await duplicate.json()).error.code).toBe("SKU_EXISTS");

  const uploaded = await request.post("/api/admin/products/image", {
    headers,
    multipart: {
      file: {
        name: "uji.jpg",
        mimeType: "image/jpeg",
        buffer: Buffer.from("test-image-bytes"),
      },
    },
  });
  expect(uploaded.status()).toBe(201);
  const imageUrl = (await uploaded.json()).data.url;
  expect(imageUrl).toMatch(/^\/products\//);

  const updated = await request.patch(`/api/admin/products/${productId}`, {
    headers,
    data: { sellPrice: 150000, imageUrl, isActive: true },
  });
  expect(updated.status()).toBe(200);

  const list = await request.get("/api/admin/products", { headers });
  expect(list.status()).toBe(200);
  const product = (await list.json()).data.products.find(
    (item: { id: string }) => item.id === productId,
  );
  expect(product.sellPrice).toBe(150000);
  expect(product.imageUrl).toBe(imageUrl);
});

test("product manager and public catalog render the product", async ({
  browser,
  request,
}) => {
  const account = await signUp(request);
  await setRole(account.email, "admin");
  const storeId = await makeStore();
  const name = `Pupuk Etalase ${randomUUID().slice(0, 6)}`;
  const created = await request.post("/api/admin/products", {
    headers,
    data: {
      storeId,
      name,
      sku: `ETL-${randomUUID().slice(0, 8)}`,
      unit: "pcs",
      sellPrice: 99000,
      buyPrice: 0,
      stockCurrent: 0,
      stockMin: 0,
    },
  });
  expect(created.status()).toBe(201);

  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/sign-in");
  await page.getByLabel("Email", { exact: true }).fill(account.email);
  await page.getByLabel("Kata sandi", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.goto("/katalog-pemilik");
  await expect(
    page.getByRole("heading", { name: "Kelola produk." }),
  ).toBeVisible();
  await expect(page.getByText(name).first()).toBeVisible();

  await page.goto("/katalog");
  await expect(page.getByText(name).first()).toBeVisible();
  await context.close();
});
