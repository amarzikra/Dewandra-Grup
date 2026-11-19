import { inArray } from "drizzle-orm";
import { db } from "@/db/index.server";
import { inventoryProductLinks } from "@/db/schema";
import { ApiError } from "@/lib/api-error";
import { InventoryClientError } from "@/lib/inventory-client.server";
import { toProductUnits, toStockQuantity } from "@/lib/inventory-rules";
import type { InventoryStockChangeItem } from "@/lib/inventory-types";
import { getInventorySnapshot } from "@/services/inventory.service.server";

export type OrderStockInput = {
  productId: string;
  qty: number;
  productName?: string;
  unit?: string;
};

export type ResolvedOrderStockItem = {
  productId: string;
  productName: string;
  unit: string;
  inventoryProductId: string;
  conversionFactor: number;
  quantity: number;
  cachedStock: number;
};

export async function resolveOrderStockItems(
  items: OrderStockInput[],
): Promise<ResolvedOrderStockItem[]> {
  if (items.length === 0) return [];

  const links = await db
    .select()
    .from(inventoryProductLinks)
    .where(
      inArray(
        inventoryProductLinks.productId,
        items.map((item) => item.productId),
      ),
    );
  const byProductId = new Map(links.map((link) => [link.productId, link]));

  return items.map((item) => {
    const link = byProductId.get(item.productId);
    if (!link)
      throw new ApiError(
        422,
        "INVENTORY_LINK_REQUIRED",
        `Barang ${item.productName ?? "ini"} belum tertaut ke aplikasi stok.`,
      );

    const conversionFactor = Number(link.conversionFactor);
    const quantity = toStockQuantity(item.qty, conversionFactor);
    if (quantity <= 0)
      throw new ApiError(
        422,
        "INVALID_STOCK_QUANTITY",
        `Jumlah ${item.productName ?? "barang"} terlalu kecil untuk satuan stok ${link.inventoryUnit}.`,
      );

    return {
      productId: item.productId,
      productName: item.productName ?? link.inventoryName,
      unit: item.unit ?? link.inventoryUnit,
      inventoryProductId: link.inventoryProductId,
      conversionFactor,
      quantity,
      cachedStock: Number(link.availableStock),
    };
  });
}

export function toStockChangeItems(
  items: ResolvedOrderStockItem[],
): InventoryStockChangeItem[] {
  return items.map((item) => ({
    productId: item.inventoryProductId,
    quantity: item.quantity,
  }));
}

export async function assertOrderStockAvailable(items: OrderStockInput[]) {
  if (items.length === 0) return;
  const snapshot = await getInventorySnapshot();

  for (const item of items) {
    const link = snapshot.byProductId.get(item.productId);
    if (!link)
      throw new ApiError(
        422,
        "INVENTORY_LINK_REQUIRED",
        `Barang ${item.productName ?? "ini"} belum tertaut ke aplikasi stok.`,
      );

    const available = toProductUnits(
      link.availableStock,
      link.conversionFactor,
    );
    if (available < item.qty)
      throw new ApiError(
        422,
        "INSUFFICIENT_STOCK",
        `Stok ${link.inventoryName} tersisa ${available} ${link.inventoryUnit}, tidak cukup untuk ${item.qty} ${item.unit ?? link.inventoryUnit}.`,
      );
  }
}

export function toInventoryApiError(error: unknown): never {
  if (error instanceof ApiError) throw error;
  if (error instanceof InventoryClientError) {
    const status = [
      "INSUFFICIENT_STOCK",
      "REQUEST_CONFLICT",
      "RETURN_WITHOUT_DEDUCTION",
      "RETURN_MISMATCH",
    ].includes(error.code)
      ? 409
      : ["INTEGRATION_NOT_READY", "INVENTORY_NOT_CONFIGURED"].includes(
            error.code,
          )
        ? 503
        : error.code === "NOT_FOUND"
          ? 404
          : error.status >= 500
            ? 502
            : 422;
    throw new ApiError(status, error.code, error.message);
  }
  throw error;
}
