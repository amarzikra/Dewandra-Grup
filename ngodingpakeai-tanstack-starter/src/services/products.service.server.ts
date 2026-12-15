import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db/index.server";
import { products, stores } from "@/db/schema";
import { ApiError } from "@/lib/api-error";
import { productImageDirectory } from "@/lib/env.server";
import type {
  CreateProductInput,
  UpdateProductInput,
} from "@/validators/products";

const IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

function isUniqueViolation(error: unknown) {
  if (typeof error !== "object" || error === null) return false;
  const candidate = error as {
    code?: string;
    cause?: { code?: string };
    message?: string;
  };
  return (
    candidate.code === "23505" ||
    candidate.cause?.code === "23505" ||
    /duplicate key|unique constraint/i.test(candidate.message ?? "")
  );
}

export async function getManagedProducts() {
  const [storeRows, productRows] = await Promise.all([
    db
      .select({ id: stores.id, name: stores.name, slug: stores.slug })
      .from(stores)
      .where(eq(stores.isActive, true))
      .orderBy(asc(stores.name)),
    db
      .select({
        id: products.id,
        storeId: products.storeId,
        storeName: stores.name,
        storeSlug: stores.slug,
        sku: products.sku,
        barcode: products.barcode,
        name: products.name,
        unit: products.unit,
        sellPrice: products.sellPrice,
        buyPrice: products.buyPrice,
        stockCurrent: products.stockCurrent,
        stockMin: products.stockMin,
        description: products.description,
        imageUrl: products.imageUrl,
        priceIsManual: products.priceIsManual,
        isActive: products.isActive,
      })
      .from(products)
      .innerJoin(stores, eq(products.storeId, stores.id))
      .orderBy(asc(stores.name), asc(products.name)),
  ]);

  return {
    stores: storeRows,
    products: productRows.map((row) => ({
      ...row,
      sellPrice: Number(row.sellPrice),
      buyPrice: Number(row.buyPrice),
      description: row.description ?? "",
      imageUrl: row.imageUrl ?? "",
    })),
  };
}

export async function createProduct(input: CreateProductInput) {
  const [store] = await db
    .select({ id: stores.id })
    .from(stores)
    .where(eq(stores.id, input.storeId))
    .limit(1);
  if (!store)
    throw new ApiError(422, "STORE_NOT_FOUND", "Toko tidak ditemukan.");

  try {
    const [created] = await db
      .insert(products)
      .values({
        storeId: input.storeId,
        name: input.name,
        sku: input.sku,
        barcode: input.barcode,
        unit: input.unit,
        sellPrice: input.sellPrice.toFixed(2),
        buyPrice: input.buyPrice.toFixed(2),
        stockCurrent: input.stockCurrent.toFixed(3),
        stockMin: input.stockMin,
        description: input.description,
        imageUrl: input.imageUrl || null,
        priceIsManual: input.priceIsManual,
        isActive: true,
      })
      .returning({ id: products.id });
    return { id: created.id };
  } catch (error) {
    if (isUniqueViolation(error))
      throw new ApiError(
        409,
        "SKU_EXISTS",
        "SKU sudah dipakai di toko ini. Gunakan SKU lain.",
      );
    throw error;
  }
}

export async function updateProduct(id: string, input: UpdateProductInput) {
  const [current] = await db
    .select({ id: products.id })
    .from(products)
    .where(eq(products.id, id))
    .limit(1);
  if (!current)
    throw new ApiError(404, "PRODUCT_NOT_FOUND", "Barang tidak ditemukan.");

  const values: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined) continue;
    if (key === "sellPrice" || key === "buyPrice")
      values[key] = Number(value).toFixed(2);
    else if (key === "stockCurrent") values[key] = Number(value).toFixed(3);
    else if (key === "imageUrl") values[key] = value || null;
    else values[key] = value;
  }

  try {
    await db.update(products).set(values).where(eq(products.id, id));
    return { id };
  } catch (error) {
    if (isUniqueViolation(error))
      throw new ApiError(
        409,
        "SKU_EXISTS",
        "SKU sudah dipakai di toko ini. Gunakan SKU lain.",
      );
    throw error;
  }
}

export async function saveProductImage(file: File) {
  const extension = IMAGE_TYPES[file.type];
  if (!extension)
    throw new ApiError(
      415,
      "UNSUPPORTED_IMAGE",
      "Format gambar harus JPG, PNG, atau WEBP.",
    );
  if (file.size > MAX_IMAGE_BYTES)
    throw new ApiError(413, "IMAGE_TOO_LARGE", "Ukuran gambar maksimal 3 MB.");

  const directory = productImageDirectory();
  await mkdir(directory, { recursive: true });
  const fileName = `${randomUUID()}${extension}`;
  await writeFile(
    join(directory, fileName),
    Buffer.from(await file.arrayBuffer()),
  );
  return { url: `/products/${fileName}` };
}
