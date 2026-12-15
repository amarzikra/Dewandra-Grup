import { resolve } from "node:path";
import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.url().refine((value) => {
    const url = new URL(value);
    return (
      ["postgres:", "postgresql:"].includes(url.protocol) &&
      Boolean(url.hostname) &&
      url.pathname.length > 1 &&
      !url.hash
    );
  }, "Set DATABASE_URL to a PostgreSQL connection string or run npm run setup."),
  BETTER_AUTH_SECRET: z
    .string()
    .min(32, "Run npm run setup to generate a secret."),
  BETTER_AUTH_URL: z
    .url()
    .refine((value) => {
      const url = new URL(value);
      return (
        ["http:", "https:"].includes(url.protocol) &&
        url.pathname === "/" &&
        !url.search &&
        !url.hash &&
        !url.username &&
        !url.password
      );
    }, "Use an origin, e.g. http://localhost:3000.")
    .default("http://localhost:3000"),
  STOK_APP_URL: z
    .url()
    .refine((value) => {
      const url = new URL(value);
      return (
        ["http:", "https:"].includes(url.protocol) &&
        url.pathname === "/" &&
        !url.search &&
        !url.hash
      );
    }, "Use an origin, e.g. http://stok.dewandra.localhost:8080.")
    .default("http://stok.dewandra.localhost:8080"),
  STOK_API_URL: z
    .url()
    .refine((value) => {
      const url = new URL(value);
      return (
        ["http:", "https:"].includes(url.protocol) &&
        url.pathname === "/" &&
        !url.search &&
        !url.hash
      );
    }, "Use the stock app's server origin, e.g. http://localhost:3001.")
    .default("http://localhost:3001"),
  INVENTORY_API_KEY: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().min(16).optional(),
  ),
  UPLOAD_DIR: z.string().min(1).optional(),
  SSO_SHARED_SECRET: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().min(32).optional(),
  ),
});

export function productImageDirectory() {
  return process.env.UPLOAD_DIR
    ? resolve(process.env.UPLOAD_DIR, "products")
    : resolve(process.cwd(), "public/products");
}

export const env = schema.parse({
  DATABASE_URL: process.env.DATABASE_URL,
  BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
  BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
  STOK_APP_URL: process.env.STOK_APP_URL,
  STOK_API_URL: process.env.STOK_API_URL,
  INVENTORY_API_KEY: process.env.INVENTORY_API_KEY,
  UPLOAD_DIR: process.env.UPLOAD_DIR,
  SSO_SHARED_SECRET: process.env.SSO_SHARED_SECRET,
});
