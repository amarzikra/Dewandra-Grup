import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { expect, test, type APIRequestContext } from "@playwright/test";

const origin = "http://localhost:3101";
const headers = { Origin: origin };

async function signUp(client: APIRequestContext) {
  const data = {
    name: "Pindai Barcode",
    email: `scan-${randomUUID()}@example.com`,
    password: "Scan-test-password-123!",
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

test("kasir membuka pemindai kamera dan tetap menyediakan input manual", async ({
  browser,
  request,
}) => {
  const account = await signUp(request);
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/sign-in");
  await page.getByLabel("Email", { exact: true }).fill(account.email);
  await page.getByLabel("Kata sandi", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.goto("/kasir");
  await page.getByRole("button", { name: "Kamera" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(
    page.getByText(/ketik SKU atau barcode di kolom barcode kasir/i),
  ).toBeVisible();
  await page.getByRole("button", { name: "Tutup", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  await expect(page.locator("#kasir-barcode")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Tambah", exact: true }),
  ).toBeVisible();
  await context.close();
});
