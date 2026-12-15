import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Pool } from "pg";
import { expect, test, type APIRequestContext } from "@playwright/test";

const origin = "http://localhost:3101";
const headers = { Origin: origin };
const vector = Array.from({ length: 1024 }, (_, index) => Math.sin(index));

async function signUp(client: APIRequestContext) {
  const data = {
    name: "Kalibrasi Owner",
    email: `kalibrasi-${randomUUID()}@example.com`,
    password: "Kalibrasi-test-password-123!",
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

async function firstStoreId() {
  const pool = new Pool({
    connectionString: process.env.STARTER_TEST_DATABASE_URL,
    max: 1,
  });
  try {
    const { rows } = await pool.query("SELECT id FROM stores ORDER BY name LIMIT 1");
    expect(rows.length).toBe(1);
    return rows[0].id as string;
  } finally {
    await pool.end();
  }
}

test("embeddings API requires a session, validates vectors, and serves an index", async ({
  request,
}) => {
  const anonymous = await request.get("/api/recognition/embeddings", { headers });
  expect(anonymous.status()).toBe(401);

  const account = await signUp(request);
  await setRole(account.email, "admin");
  const storeId = await firstStoreId();
  const created = await request.post("/api/admin/products", {
    headers,
    data: {
      storeId,
      name: `Barang Ciru ${randomUUID().slice(0, 6)}`,
      sku: `CIRI-${randomUUID().slice(0, 8)}`,
      barcode: "",
      unit: "pcs",
      sellPrice: 10000,
      buyPrice: 0,
      stockCurrent: 1,
      stockMin: 0,
      description: "",
      imageUrl: "",
    },
  });
  expect(created.status()).toBe(201);
  const productId = (await created.json()).data.id;
  const url = `/api/admin/products/${productId}/embeddings`;

  const invalid = await request.put(url, {
    headers,
    data: { vectors: [[1, 2, 3]] },
  });
  expect(invalid.status()).toBe(422);

  const saved = await request.put(url, {
    headers,
    data: { vectors: [vector, vector] },
  });
  expect(saved.status()).toBe(200);
  expect((await saved.json()).data.count).toBe(2);

  const index = await request.get("/api/recognition/embeddings", { headers });
  expect(index.status()).toBe(200);
  const data = (await index.json()).data;
  expect(data.dims).toBe(1024);
  const item = data.items.find(
    (entry: { productId: string }) => entry.productId === productId,
  );
  expect(item.vectors.length).toBe(2);
  expect(Buffer.from(item.vectors[0], "base64").length).toBe(1024 * 4);

  const removed = await request.delete(url, { headers });
  expect(removed.status()).toBe(200);
  const after = await request.get("/api/recognition/embeddings", { headers });
  expect(
    (await after.json()).data.items.some(
      (entry: { productId: string }) => entry.productId === productId,
    ),
  ).toBe(false);
});
