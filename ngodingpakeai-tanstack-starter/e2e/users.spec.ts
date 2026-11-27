import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Pool } from "pg";
import { expect, test, type APIRequestContext } from "@playwright/test";

const origin = "http://localhost:3101";
const headers = { Origin: origin };

async function signUp(client: APIRequestContext, name: string) {
  const data = {
    name,
    email: `users-${randomUUID()}@example.com`,
    password: "Users-test-password-123!",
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

test("user management requires a session and the admin role", async ({
  request,
}) => {
  const target = randomUUID();
  for (const [method, url] of [
    ["GET", "/api/admin/users"],
    ["POST", "/api/admin/users"],
    ["POST", `/api/admin/users/${target}/status`],
  ]) {
    const response = await request.fetch(url, { method, headers });
    expect(response.status()).toBe(401);
  }

  await signUp(request, "Default Account");
  const forbidden = await request.get("/api/admin/users", { headers });
  expect(forbidden.status()).toBe(403);
  expect((await forbidden.json()).error.code).toBe("FORBIDDEN");
});

test("an admin creates, deactivates, reactivates, and audits an account", async ({
  request,
}) => {
  const admin = await signUp(request, "Owner Account");
  await setRole(admin.email, "admin");

  const listing = await request.get("/api/admin/users", { headers });
  expect(listing.status()).toBe(200);
  const { stores } = await listing.json();
  expect(stores.length).toBeGreaterThan(0);

  const email = `cashier-${randomUUID()}@example.com`;
  const created = await request.post("/api/admin/users", {
    headers,
    data: {
      name: "Kasir Baru",
      email,
      password: "Kasir-test-password-123!",
      role: "user",
      storeId: stores[0].id,
    },
  });
  expect(created.status()).toBe(201);
  const userId = (await created.json()).data.id;

  async function findUser() {
    const response = await request.get("/api/admin/users", { headers });
    const body = await response.json();
    return {
      user: body.users.find((item: { id: string }) => item.id === userId),
      activities: body.activities,
    };
  }

  const afterCreate = await findUser();
  expect(afterCreate.user.active).toBe(true);
  expect(afterCreate.user.storeId).toBe(stores[0].id);
  expect(afterCreate.user.storeSlug).toBe(stores[0].slug);

  const deactivated = await request.post(`/api/admin/users/${userId}/status`, {
    headers,
    data: { active: false },
  });
  expect(deactivated.status()).toBe(200);
  const afterBan = await findUser();
  expect(afterBan.user.active).toBe(false);
  expect(
    afterBan.activities.some((item: { text: string }) =>
      item.text.includes("dinonaktifkan"),
    ),
  ).toBe(true);

  const reactivated = await request.post(`/api/admin/users/${userId}/status`, {
    headers,
    data: { active: true },
  });
  expect(reactivated.status()).toBe(200);
  expect((await findUser()).user.active).toBe(true);
});

test("the pengguna page shows real accounts only to an admin", async ({
  browser,
  request,
}) => {
  const account = await signUp(request, "Page Admin");
  await setRole(account.email, "admin");

  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/sign-in");
  await page.getByLabel("Email", { exact: true }).fill(account.email);
  await page.getByLabel("Kata sandi", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.goto("/pengguna");
  await expect(
    page.getByRole("heading", { name: /Pengguna & akses/ }),
  ).toBeVisible();
  await expect(page.getByText("Data database")).toBeVisible();
  await context.close();
});
