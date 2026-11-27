import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db/index.server";
import {
  inventoryProductLinks,
  inventoryStoreLinks,
  products,
  stores,
} from "@/db/schema";
import { ApiError } from "@/lib/api-error";
import {
  fetchInventoryCatalog,
  fetchInventoryProducts,
  fetchInventoryStores,
  InventoryClientError,
  type InventoryProduct,
  type InventoryStore,
} from "@/lib/inventory-client.server";
import {
  suggestInventoryProduct,
  suggestInventoryStoreCode,
  toProductUnits,
  unitConversionError,
} from "@/lib/inventory-rules";
import type { StoreScope } from "@/lib/store-access.server";
import type { InventoryMutationInput } from "@/validators/inventory";

type ProductLinkRow = typeof inventoryProductLinks.$inferSelect;

export type InventorySnapshotEntry = {
  inventoryProductId: string;
  inventoryStoreId: string;
  inventorySku: string;
  inventoryName: string;
  inventoryUnit: string;
  conversionFactor: number;
  availableStock: number;
  availableMinStock: number;
  stockSyncedAt: Date | null;
  live: boolean;
};

export type InventorySnapshot = {
  source: "live" | "cache" | "unlinked";
  message: string | null;
  checkedAt: string;
  byProductId: Map<string, InventorySnapshotEntry>;
};

export type InventoryStoreLinkView = {
  storeId: string;
  storeName: string;
  storeSlug: string;
  storeCategory: string;
  storeActive: boolean;
  suggestedCode: string | null;
  link: {
    inventoryStoreId: string;
    inventoryStoreCode: string;
    inventoryStoreName: string;
    syncedAt: string | null;
  } | null;
};

export type InventoryProductLinkView = {
  productId: string;
  productStoreId: string;
  productName: string;
  productSku: string;
  productUnit: string;
  productSellPrice: number;
  productMinStock: number;
  productActive: boolean;
  link: {
    inventoryProductId: string;
    inventorySku: string;
    inventoryName: string;
    inventoryUnit: string;
    conversionFactor: number;
    availableStock: number;
    availableMinStock: number;
    stockSyncedAt: string | null;
    live: boolean;
  } | null;
  suggestedInventoryProductId: string | null;
  suggestedConversionFactor: number | null;
  suggestionReason: string | null;
  suggestionScore: number | null;
};

export type InventoryOverview = {
  api: {
    ok: boolean;
    message: string | null;
    checkedAt: string;
  };
  stores: InventoryStoreLinkView[];
  products: InventoryProductLinkView[];
  inventoryStores: InventoryStore[];
  inventoryProducts: InventoryProduct[];
  summary: {
    linkedStores: number;
    totalStores: number;
    linkedProducts: number;
    totalProducts: number;
    lowStockProducts: number;
    unlinkedProducts: number;
    lastSyncedAt: string | null;
  };
};

function toApiError(error: unknown) {
  if (error instanceof InventoryClientError)
    return new ApiError(error.status, error.code, error.message);
  return new ApiError(
    502,
    "INVENTORY_UNAVAILABLE",
    "Aplikasi stok tidak dapat dihubungi.",
  );
}

function iso(value: Date | string | null | undefined) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function entryFromCache(link: ProductLinkRow): InventorySnapshotEntry {
  return {
    inventoryProductId: link.inventoryProductId,
    inventoryStoreId: link.inventoryStoreId,
    inventorySku: link.inventorySku,
    inventoryName: link.inventoryName,
    inventoryUnit: link.inventoryUnit,
    conversionFactor: Number(link.conversionFactor),
    availableStock: Number(link.availableStock),
    availableMinStock: Number(link.availableMinStock),
    stockSyncedAt: link.stockSyncedAt,
    live: false,
  };
}

export async function getInventorySnapshot(
  scope: StoreScope | null = null,
): Promise<InventorySnapshot> {
  const checkedAt = new Date().toISOString();
  let links: ProductLinkRow[];

  if (scope?.storeIds) {
    if (scope.storeIds.length === 0)
      return {
        source: "unlinked",
        message: null,
        checkedAt,
        byProductId: new Map(),
      };
    const allowedProducts = await db
      .select({ id: products.id })
      .from(products)
      .where(inArray(products.storeId, scope.storeIds));
    if (allowedProducts.length === 0)
      return {
        source: "unlinked",
        message: null,
        checkedAt,
        byProductId: new Map(),
      };
    links = await db
      .select()
      .from(inventoryProductLinks)
      .where(
        inArray(
          inventoryProductLinks.productId,
          allowedProducts.map((product) => product.id),
        ),
      );
  } else {
    links = await db.select().from(inventoryProductLinks);
  }

  if (links.length === 0)
    return {
      source: "unlinked",
      message: null,
      checkedAt,
      byProductId: new Map(),
    };

  try {
    const liveProducts = await fetchInventoryProducts();
    const byInventoryId = new Map(
      liveProducts.map((product) => [product.id, product]),
    );
    const byProductId = new Map<string, InventorySnapshotEntry>();
    for (const link of links) {
      const live = byInventoryId.get(link.inventoryProductId);
      byProductId.set(
        link.productId,
        live
          ? {
              inventoryProductId: link.inventoryProductId,
              inventoryStoreId: link.inventoryStoreId,
              inventorySku: link.inventorySku,
              inventoryName: link.inventoryName,
              inventoryUnit: link.inventoryUnit,
              conversionFactor: Number(link.conversionFactor),
              availableStock: live.currentStock,
              availableMinStock: live.minStock,
              stockSyncedAt: new Date(),
              live: true,
            }
          : entryFromCache(link),
      );
    }
    return {
      source: "live",
      message: null,
      checkedAt,
      byProductId,
    };
  } catch (error) {
    return {
      source: "cache",
      message:
        error instanceof InventoryClientError
          ? error.message
          : "Stok langsung tidak tersedia; memakai angka terakhir.",
      checkedAt,
      byProductId: new Map(
        links.map((link) => [link.productId, entryFromCache(link)]),
      ),
    };
  }
}

export async function getInventoryOverview(): Promise<InventoryOverview> {
  const [storeRows, productRows, storeLinks, productLinks] = await Promise.all([
    db.select().from(stores).orderBy(asc(stores.name)),
    db
      .select()
      .from(products)
      .orderBy(asc(products.storeId), asc(products.name)),
    db.select().from(inventoryStoreLinks),
    db.select().from(inventoryProductLinks),
  ]);

  let inventoryStores: InventoryStore[] = [];
  let inventoryProducts: InventoryProduct[] = [];
  let apiOk = true;
  let apiMessage: string | null = null;
  const checkedAt = new Date().toISOString();

  try {
    const catalog = await fetchInventoryCatalog();
    inventoryStores = catalog.stores;
    inventoryProducts = catalog.products;
  } catch (error) {
    apiOk = false;
    apiMessage =
      error instanceof InventoryClientError
        ? error.message
        : "Aplikasi stok tidak dapat dihubungi.";
  }

  const storeLinksById = new Map(
    storeLinks.map((link) => [link.storeId, link]),
  );
  const productLinksById = new Map(
    productLinks.map((link) => [link.productId, link]),
  );
  const liveProductsById = new Map(
    inventoryProducts.map((product) => [product.id, product]),
  );

  const storeViews: InventoryStoreLinkView[] = storeRows.map((store) => {
    const link = storeLinksById.get(store.id);
    return {
      storeId: store.id,
      storeName: store.name,
      storeSlug: store.slug,
      storeCategory: store.category,
      storeActive: store.isActive,
      suggestedCode: suggestInventoryStoreCode(store.category, store.slug),
      link: link
        ? {
            inventoryStoreId: link.inventoryStoreId,
            inventoryStoreCode: link.inventoryStoreCode,
            inventoryStoreName: link.inventoryStoreName,
            syncedAt: iso(link.syncedAt),
          }
        : null,
    };
  });

  const productViews: InventoryProductLinkView[] = productRows.map(
    (product) => {
      const link = productLinksById.get(product.id);
      const storeLink = storeLinksById.get(product.storeId);
      const live = link ? liveProductsById.get(link.inventoryProductId) : null;
      const candidates = storeLink
        ? inventoryProducts.filter(
            (candidate) => candidate.storeId === storeLink.inventoryStoreId,
          )
        : [];
      const suggestion = storeLink
        ? suggestInventoryProduct({
            name: product.name,
            sku: product.sku,
            unit: product.unit,
            candidates,
          })
        : null;

      return {
        productId: product.id,
        productStoreId: product.storeId,
        productName: product.name,
        productSku: product.sku,
        productUnit: product.unit,
        productSellPrice: Number(product.sellPrice),
        productMinStock: product.stockMin,
        productActive: product.isActive,
        link: link
          ? {
              inventoryProductId: link.inventoryProductId,
              inventorySku: link.inventorySku,
              inventoryName: link.inventoryName,
              inventoryUnit: link.inventoryUnit,
              conversionFactor: Number(link.conversionFactor),
              availableStock: live
                ? live.currentStock
                : Number(link.availableStock),
              availableMinStock: live
                ? live.minStock
                : Number(link.availableMinStock),
              stockSyncedAt: iso(live ? new Date() : link.stockSyncedAt),
              live: Boolean(live),
            }
          : null,
        suggestedInventoryProductId: suggestion?.inventoryProductId ?? null,
        suggestedConversionFactor: suggestion?.conversionFactor ?? null,
        suggestionReason: suggestion?.reason ?? null,
        suggestionScore: suggestion?.score ?? null,
      };
    },
  );

  const linkedProducts = productViews.filter((product) => product.link);
  const lowStockProducts = linkedProducts.filter(
    (product) =>
      product.link &&
      toProductUnits(
        product.link.availableStock,
        product.link.conversionFactor,
      ) <=
        toProductUnits(
          product.link.availableMinStock,
          product.link.conversionFactor,
        ),
  );
  const syncedDates = productLinks
    .map((link) => link.stockSyncedAt)
    .filter((value): value is Date => Boolean(value))
    .sort((left, right) => right.getTime() - left.getTime());

  return {
    api: { ok: apiOk, message: apiMessage, checkedAt },
    stores: storeViews,
    products: productViews,
    inventoryStores,
    inventoryProducts,
    summary: {
      linkedStores: storeLinks.length,
      totalStores: storeViews.length,
      linkedProducts: linkedProducts.length,
      totalProducts: productViews.length,
      lowStockProducts: lowStockProducts.length,
      unlinkedProducts: productViews.length - linkedProducts.length,
      lastSyncedAt: iso(syncedDates[0]),
    },
  };
}

export async function syncLinkedStock() {
  const links = await db.select().from(inventoryProductLinks);
  if (links.length === 0) return { updated: 0, missing: 0 };
  try {
    const liveProducts = await fetchInventoryProducts();
    const byId = new Map(liveProducts.map((product) => [product.id, product]));
    let updated = 0;
    let missing = 0;
    const now = new Date();
    for (const link of links) {
      const live = byId.get(link.inventoryProductId);
      if (!live) {
        missing += 1;
        await db
          .update(inventoryProductLinks)
          .set({
            availableStock: "0",
            availableMinStock: "0",
            stockSyncedAt: now,
          })
          .where(eq(inventoryProductLinks.id, link.id));
        continue;
      }
      await db
        .update(inventoryProductLinks)
        .set({
          inventorySku: live.sku,
          inventoryName: live.name,
          inventoryUnit: live.unit,
          availableStock: live.currentStock.toFixed(2),
          availableMinStock: live.minStock.toFixed(2),
          stockSyncedAt: now,
        })
        .where(eq(inventoryProductLinks.id, link.id));
      updated += 1;
    }
    await db
      .update(inventoryStoreLinks)
      .set({ syncedAt: now })
      .where(
        inArray(inventoryStoreLinks.inventoryStoreId, [
          ...new Set(links.map((link) => link.inventoryStoreId)),
        ]),
      );
    return { updated, missing };
  } catch (error) {
    throw toApiError(error);
  }
}

async function assertStoreCanChange(storeId: string) {
  const storeProductRows = await db
    .select({ id: products.id })
    .from(products)
    .where(eq(products.storeId, storeId));
  if (storeProductRows.length === 0) return;

  const productLinks = await db
    .select({ id: inventoryProductLinks.id })
    .from(inventoryProductLinks)
    .where(
      inArray(
        inventoryProductLinks.productId,
        storeProductRows.map((product) => product.id),
      ),
    )
    .limit(1);
  if (productLinks.length > 0)
    throw new ApiError(
      409,
      "STORE_HAS_PRODUCT_LINKS",
      "Lepas tautan produk toko ini sebelum mengganti toko stok.",
    );
}

export async function linkInventoryStore(input: {
  storeId: string;
  inventoryStoreId: string;
}) {
  const [store] = await db
    .select()
    .from(stores)
    .where(eq(stores.id, input.storeId))
    .limit(1);
  if (!store)
    throw new ApiError(404, "STORE_NOT_FOUND", "Toko tidak ditemukan.");

  let inventoryStores: InventoryStore[];
  try {
    inventoryStores = await fetchInventoryStores();
  } catch (error) {
    throw toApiError(error);
  }
  const inventoryStore = inventoryStores.find(
    (candidate) => candidate.id === input.inventoryStoreId,
  );
  if (!inventoryStore)
    throw new ApiError(
      422,
      "INVENTORY_STORE_NOT_FOUND",
      "Toko stok tidak ditemukan atau tidak aktif.",
    );

  const [byStore] = await db
    .select()
    .from(inventoryStoreLinks)
    .where(eq(inventoryStoreLinks.storeId, input.storeId))
    .limit(1);
  const [byInventory] = await db
    .select()
    .from(inventoryStoreLinks)
    .where(eq(inventoryStoreLinks.inventoryStoreId, input.inventoryStoreId))
    .limit(1);
  if (byInventory && byInventory.storeId !== input.storeId)
    throw new ApiError(
      409,
      "INVENTORY_STORE_ALREADY_LINKED",
      "Toko stok ini sudah ditautkan ke toko Dewandra lain.",
    );

  if (byStore && byStore.inventoryStoreId !== input.inventoryStoreId)
    await assertStoreCanChange(input.storeId);

  const values = {
    storeId: input.storeId,
    inventoryStoreId: inventoryStore.id,
    inventoryStoreCode: inventoryStore.code,
    inventoryStoreName: inventoryStore.name,
    syncedAt: new Date(),
  };

  if (byStore) {
    const [updated] = await db
      .update(inventoryStoreLinks)
      .set(values)
      .where(eq(inventoryStoreLinks.id, byStore.id))
      .returning();
    return updated;
  }

  const [created] = await db
    .insert(inventoryStoreLinks)
    .values(values)
    .returning();
  return created;
}

export async function unlinkInventoryStore(input: { storeId: string }) {
  const storeProductRows = await db
    .select({ id: products.id })
    .from(products)
    .where(eq(products.storeId, input.storeId));
  if (storeProductRows.length > 0) {
    const linked = await db
      .select({ id: inventoryProductLinks.id })
      .from(inventoryProductLinks)
      .where(
        inArray(
          inventoryProductLinks.productId,
          storeProductRows.map((product) => product.id),
        ),
      )
      .limit(1);
    if (linked.length > 0)
      throw new ApiError(
        409,
        "STORE_HAS_PRODUCT_LINKS",
        "Lepas tautan produk toko ini terlebih dahulu.",
      );
  }

  const [removed] = await db
    .delete(inventoryStoreLinks)
    .where(eq(inventoryStoreLinks.storeId, input.storeId))
    .returning({ id: inventoryStoreLinks.id });
  if (!removed)
    throw new ApiError(404, "STORE_LINK_NOT_FOUND", "Tautan toko tidak ada.");
  return removed;
}

export async function linkInventoryProduct(input: {
  productId: string;
  inventoryProductId: string;
  conversionFactor?: number;
}) {
  const [product] = await db
    .select()
    .from(products)
    .where(eq(products.id, input.productId))
    .limit(1);
  if (!product)
    throw new ApiError(404, "PRODUCT_NOT_FOUND", "Barang tidak ditemukan.");

  const [storeLink] = await db
    .select()
    .from(inventoryStoreLinks)
    .where(eq(inventoryStoreLinks.storeId, product.storeId))
    .limit(1);
  if (!storeLink)
    throw new ApiError(
      422,
      "STORE_NOT_LINKED",
      "Tautkan toko barang ini ke toko stok terlebih dahulu.",
    );

  let liveProducts: InventoryProduct[];
  try {
    liveProducts = await fetchInventoryProducts();
  } catch (error) {
    throw toApiError(error);
  }
  const inventoryProduct = liveProducts.find(
    (candidate) => candidate.id === input.inventoryProductId,
  );
  if (!inventoryProduct)
    throw new ApiError(
      422,
      "INVENTORY_PRODUCT_NOT_FOUND",
      "Barang stok tidak ditemukan atau tidak aktif.",
    );
  if (inventoryProduct.storeId !== storeLink.inventoryStoreId)
    throw new ApiError(
      422,
      "INVENTORY_STORE_MISMATCH",
      "Barang stok berasal dari toko yang berbeda dengan toko barang ini.",
    );

  const conversionError = unitConversionError(
    product.unit,
    inventoryProduct.unit,
    input.conversionFactor,
  );
  if (conversionError)
    throw new ApiError(422, "UNIT_CONVERSION_REQUIRED", conversionError);
  const conversionFactor = input.conversionFactor ?? 1;

  const [byProduct] = await db
    .select()
    .from(inventoryProductLinks)
    .where(eq(inventoryProductLinks.productId, input.productId))
    .limit(1);
  const [byInventory] = await db
    .select()
    .from(inventoryProductLinks)
    .where(
      eq(inventoryProductLinks.inventoryProductId, input.inventoryProductId),
    )
    .limit(1);
  if (byInventory && byInventory.productId !== input.productId)
    throw new ApiError(
      409,
      "INVENTORY_PRODUCT_ALREADY_LINKED",
      "Barang stok ini sudah ditautkan ke barang Dewandra lain.",
    );

  const values = {
    productId: input.productId,
    inventoryProductId: inventoryProduct.id,
    inventoryStoreId: inventoryProduct.storeId,
    inventorySku: inventoryProduct.sku,
    inventoryName: inventoryProduct.name,
    inventoryUnit: inventoryProduct.unit,
    conversionFactor: conversionFactor.toFixed(4),
    availableStock: inventoryProduct.currentStock.toFixed(2),
    availableMinStock: inventoryProduct.minStock.toFixed(2),
    stockSyncedAt: new Date(),
  };

  if (byProduct) {
    const [updated] = await db
      .update(inventoryProductLinks)
      .set(values)
      .where(eq(inventoryProductLinks.id, byProduct.id))
      .returning();
    return updated;
  }

  const [created] = await db
    .insert(inventoryProductLinks)
    .values(values)
    .returning();
  return created;
}

export async function unlinkInventoryProduct(input: { productId: string }) {
  const [removed] = await db
    .delete(inventoryProductLinks)
    .where(eq(inventoryProductLinks.productId, input.productId))
    .returning({ id: inventoryProductLinks.id });
  if (!removed)
    throw new ApiError(
      404,
      "PRODUCT_LINK_NOT_FOUND",
      "Tautan barang tidak ada.",
    );
  return removed;
}

export async function linkSuggestedProducts() {
  const overview = await getInventoryOverview();
  const candidates = overview.products
    .filter((product) => !product.link && product.suggestedInventoryProductId)
    .slice(0, 50);
  const failed: string[] = [];
  let linked = 0;
  for (const candidate of candidates) {
    try {
      await linkInventoryProduct({
        productId: candidate.productId,
        inventoryProductId: candidate.suggestedInventoryProductId!,
        conversionFactor: candidate.suggestedConversionFactor ?? undefined,
      });
      linked += 1;
    } catch {
      failed.push(candidate.productName);
    }
  }
  return { linked, failed, candidates: candidates.length };
}

export async function applyInventoryMutation(input: InventoryMutationInput) {
  switch (input.action) {
    case "link-store":
      return linkInventoryStore(input);
    case "unlink-store":
      return unlinkInventoryStore(input);
    case "link-product":
      return linkInventoryProduct(input);
    case "unlink-product":
      return unlinkInventoryProduct(input);
    case "sync":
      return syncLinkedStock();
    case "link-suggested-products":
      return linkSuggestedProducts();
  }
}
