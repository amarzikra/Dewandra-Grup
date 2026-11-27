import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const origin = "http://localhost:3101";
const headers = { Origin: origin };

function payload() {
  return {
    name: "Penguji Kontak",
    email: `contact-${randomUUID()}@example.com`,
    phone: "081234567890",
    message: "Menanyakan ketersediaan pupuk urea.",
  };
}

test("contact API validates input, checks origin, and persists messages", async ({
  request,
}) => {
  const invalid = await request.post("/api/contact", {
    headers,
    data: { name: "", email: "bukan-email", message: "" },
  });
  expect(invalid.status()).toBe(422);
  expect((await invalid.json()).error.code).toBe("VALIDATION_ERROR");

  const crossSite = await request.post("/api/contact", {
    headers: { Origin: "https://contoh.test" },
    data: payload(),
  });
  expect(crossSite.status()).toBe(403);
  expect((await crossSite.json()).error.code).toBe("FORBIDDEN_ORIGIN");

  const created = await request.post("/api/contact", {
    headers,
    data: payload(),
  });
  expect(created.status()).toBe(201);
  const { data } = await created.json();
  expect(typeof data.id).toBe("string");
});

test("a visitor can send a message from the contact page", async ({ page }) => {
  await page.goto("/profil-kontak");
  await page.locator("#contact-name").fill("Penguji Kontak");
  await page
    .locator("#contact-email")
    .fill(`contact-${randomUUID()}@example.com`);
  await page.locator("#contact-phone").fill("081234567890");
  await page.locator("#contact-message").fill("Menanyakan harga kertas A4.");
  await page.getByRole("button", { name: /Kirim pesan/ }).click();
  await expect(page.getByText("Pesan terkirim")).toBeVisible();
});
