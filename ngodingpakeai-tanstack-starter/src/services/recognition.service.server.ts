import { and, asc, eq, gte, inArray, sql } from "drizzle-orm";
import { db } from "@/db/index.server";
import {
  productEmbeddings,
  products,
  saleItems,
  sales,
  stores,
} from "@/db/schema";
import { normalizeVector } from "@/features/sunlit/vision/matcher.js";
import { ApiError } from "@/lib/api-error";
import {
  ALL_STORES,
  assertStoreAllowed,
  type StoreScope,
} from "@/lib/store-access.server";
import type { SaveEmbeddingsInput } from "@/validators/recognition";

const EMBEDDING_DIMS = 1024;

function encodeVector(vector: number[]): string {
  const floats = Float32Array.from(normalizeVector(vector));
  return Buffer.from(floats.buffer, floats.byteOffset, floats.byteLength).toString(
    "base64",
  );
}

export async function getRecognitionIndex(scope: StoreScope | null) {
  const rows = await db
    .select({
      productId: productEmbeddings.productId,
      vector: productEmbeddings.vector,
      createdAt: productEmbeddings.createdAt,
    })
    .from(productEmbeddings)
    .innerJoin(products, eq(productEmbeddings.productId, products.id))
    .where(
      and(
        eq(products.isActive, true),
        scope?.storeIds ? inArray(products.storeId, scope.storeIds) : undefined,
      ),
    )
    .orderBy(asc(productEmbeddings.productId), asc(productEmbeddings.createdAt));

  const grouped = new Map<string, string[]>();
  let latest = 0;
  for (const row of rows) {
    if (!Array.isArray(row.vector) || row.vector.length !== EMBEDDING_DIMS)
      continue;
    const vectors = grouped.get(row.productId) ?? [];
    vectors.push(encodeVector(row.vector));
    grouped.set(row.productId, vectors);
    const timestamp = row.createdAt.getTime();
    if (timestamp > latest) latest = timestamp;
  }

  return {
    dims: EMBEDDING_DIMS,
    version: latest > 0 ? new Date(latest).toISOString() : "empty",
    items: Array.from(grouped, ([productId, vectors]) => ({
      productId,
      vectors,
    })),
  };
}

export async function getCalibrationData(scope: StoreScope | null) {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [storeRows, productRows, embeddingRows, soldRows] = await Promise.all([
    db
      .select({ id: stores.id, name: stores.name })
      .from(stores)
      .where(eq(stores.isActive, true))
      .orderBy(asc(stores.name)),
    db
      .select({
        id: products.id,
        name: products.name,
        sku: products.sku,
        storeId: products.storeId,
        storeName: stores.name,
        storeSlug: stores.slug,
        imageUrl: products.imageUrl,
      })
      .from(products)
      .innerJoin(stores, eq(products.storeId, stores.id))
      .where(
        and(
          eq(products.isActive, true),
          scope?.storeIds ? inArray(products.storeId, scope.storeIds) : undefined,
        ),
      )
      .orderBy(asc(stores.name), asc(products.name)),
    db
      .select({
        productId: productEmbeddings.productId,
        count: sql<number>`count(*)::int`,
      })
      .from(productEmbeddings)
      .groupBy(productEmbeddings.productId),
    db
      .select({
        productId: saleItems.productId,
        qty: sql<number>`coalesce(sum(${saleItems.qty}), 0)::int`,
      })
      .from(saleItems)
      .innerJoin(sales, eq(saleItems.saleId, sales.id))
      .where(
        and(
          eq(sales.status, "paid"),
          gte(sales.saleDate, since),
          scope?.storeIds
            ? inArray(sales.storeId, scope.storeIds)
            : undefined,
        ),
      )
      .groupBy(saleItems.productId),
  ]);

  const embeddingCounts = new Map(
    embeddingRows.map((row) => [row.productId, row.count]),
  );
  const soldCounts = new Map(soldRows.map((row) => [row.productId, row.qty]));
  const list = productRows.map((product) => ({
    ...product,
    imageUrl: product.imageUrl ?? "",
    embeddingCount: embeddingCounts.get(product.id) ?? 0,
    sold30d: soldCounts.get(product.id) ?? 0,
  }));
  list.sort(
    (left, right) =>
      right.sold30d - left.sold30d || left.name.localeCompare(right.name),
  );

  return { stores: storeRows, products: list };
}

async function assertProductAllowed(productId: string, scope: StoreScope | null) {
  const [product] = await db
    .select({ id: products.id, storeId: products.storeId })
    .from(products)
    .where(eq(products.id, productId))
    .limit(1);
  if (!product)
    throw new ApiError(404, "PRODUCT_NOT_FOUND", "Barang tidak ditemukan.");
  assertStoreAllowed(scope ?? ALL_STORES, product.storeId);
  return product;
}

export async function saveProductEmbeddings(
  productId: string,
  input: SaveEmbeddingsInput,
  scope: StoreScope | null,
) {
  await assertProductAllowed(productId, scope);
  const values = input.vectors.map((vector) => ({
    productId,
    vector: Array.from(normalizeVector(vector)),
    source: "calibration",
  }));
  await db.transaction(async (tx) => {
    await tx
      .delete(productEmbeddings)
      .where(eq(productEmbeddings.productId, productId));
    await tx.insert(productEmbeddings).values(values);
  });
  return { count: values.length };
}

export async function deleteProductEmbeddings(
  productId: string,
  scope: StoreScope | null,
) {
  await assertProductAllowed(productId, scope);
  await db
    .delete(productEmbeddings)
    .where(eq(productEmbeddings.productId, productId));
  return { id: productId };
}
