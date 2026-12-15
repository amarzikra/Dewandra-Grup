import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db/index.server";
import {
  products,
  purchaseItems,
  purchases,
  saleItems,
  sales,
  stockMovements,
  stores,
  suppliers,
  user,
} from "@/db/schema";
import {
  formatDateLabel,
  type RiwayatData,
  type RiwayatItem,
  type RiwayatStockMove,
  type RiwayatTransaction,
} from "@/lib/riwayat";
import type { StoreScope } from "@/lib/store-access.server";

const RECENT_LIMIT = 300;

export async function getRiwayatData(
  scope: StoreScope | null = null,
): Promise<RiwayatData> {
  const [storeRows, saleRows, purchaseRows] = await Promise.all([
    db
      .select({ id: stores.id, name: stores.name, slug: stores.slug })
      .from(stores)
      .where(
        and(
          eq(stores.isActive, true),
          scope?.storeIds ? inArray(stores.id, scope.storeIds) : undefined,
        ),
      )
      .orderBy(asc(stores.name)),
    db
      .select({
        id: sales.id,
        invoiceNumber: sales.invoiceNumber,
        storeSlug: stores.slug,
        storeName: stores.name,
        party: user.name,
        saleDate: sales.saleDate,
        discountAmount: sales.discountAmount,
        totalAmount: sales.totalAmount,
        paymentMethod: sales.paymentMethod,
        status: sales.status,
      })
      .from(sales)
      .innerJoin(stores, eq(sales.storeId, stores.id))
      .leftJoin(user, eq(sales.userId, user.id))
      .where(
        scope?.storeIds ? inArray(sales.storeId, scope.storeIds) : undefined,
      )
      .orderBy(desc(sales.saleDate))
      .limit(RECENT_LIMIT),
    db
      .select({
        id: purchases.id,
        invoiceNumber: purchases.invoiceNumber,
        storeSlug: stores.slug,
        storeName: stores.name,
        party: suppliers.name,
        purchaseDate: purchases.purchaseDate,
        totalAmount: purchases.totalAmount,
        paymentMethod: purchases.paymentMethod,
      })
      .from(purchases)
      .innerJoin(stores, eq(purchases.storeId, stores.id))
      .innerJoin(suppliers, eq(purchases.supplierId, suppliers.id))
      .where(
        scope?.storeIds
          ? inArray(purchases.storeId, scope.storeIds)
          : undefined,
      )
      .orderBy(desc(purchases.purchaseDate))
      .limit(RECENT_LIMIT),
  ]);

  const saleIds = saleRows.map((row) => row.id);
  const purchaseIds = purchaseRows.map((row) => row.id);
  const referenceIds = [...saleIds, ...purchaseIds];

  const [saleItemRows, purchaseItemRows, movementRows] = await Promise.all([
    saleIds.length
      ? db
          .select({
            saleId: saleItems.saleId,
            name: saleItems.productName,
            qty: saleItems.qty,
            price: saleItems.sellPrice,
            subtotal: saleItems.subtotal,
            unit: saleItems.unit,
          })
          .from(saleItems)
          .where(inArray(saleItems.saleId, saleIds))
      : Promise.resolve([]),
    purchaseIds.length
      ? db
          .select({
            purchaseId: purchaseItems.purchaseId,
            name: purchaseItems.productName,
            qty: purchaseItems.qty,
            price: purchaseItems.buyPrice,
            subtotal: purchaseItems.subtotal,
            unit: purchaseItems.unit,
          })
          .from(purchaseItems)
          .where(inArray(purchaseItems.purchaseId, purchaseIds))
      : Promise.resolve([]),
    referenceIds.length
      ? db
          .select({
            referenceId: stockMovements.referenceId,
            product: products.name,
            change: stockMovements.qtyChange,
            after: stockMovements.stockAfter,
            note: stockMovements.notes,
          })
          .from(stockMovements)
          .innerJoin(products, eq(stockMovements.productId, products.id))
          .where(inArray(stockMovements.referenceId, referenceIds))
      : Promise.resolve([]),
  ]);

  const saleItemsById = new Map<string, RiwayatItem[]>();
  for (const row of saleItemRows) {
    const items = saleItemsById.get(row.saleId) ?? [];
    items.push({
      name: row.name,
      qty: Number(row.qty),
      price: Number(row.price),
      subtotal: Number(row.subtotal),
      unit: row.unit,
    });
    saleItemsById.set(row.saleId, items);
  }

  const purchaseItemsById = new Map<string, RiwayatItem[]>();
  for (const row of purchaseItemRows) {
    const items = purchaseItemsById.get(row.purchaseId) ?? [];
    items.push({
      name: row.name,
      qty: Number(row.qty),
      price: Number(row.price),
      subtotal: Number(row.subtotal),
      unit: row.unit,
    });
    purchaseItemsById.set(row.purchaseId, items);
  }

  const movementsById = new Map<string, RiwayatStockMove[]>();
  for (const row of movementRows) {
    if (!row.referenceId) continue;
    const moves = movementsById.get(row.referenceId) ?? [];
    moves.push({
      product: row.product,
      change: Number(row.change),
      after: Number(row.after),
      note: row.note ?? "",
    });
    movementsById.set(row.referenceId, moves);
  }

  const transactions: RiwayatTransaction[] = [
    ...saleRows.map((row) => ({
      id: row.id,
      invoice: row.invoiceNumber,
      type: "sale" as const,
      storeId: row.storeSlug,
      store: row.storeName,
      party: row.party ?? "Kasir",
      date: row.saleDate.toISOString(),
      dateLabel: formatDateLabel(row.saleDate),
      paymentMethod: row.paymentMethod,
      status: row.status,
      discount: Number(row.discountAmount),
      total: Number(row.totalAmount),
      items: saleItemsById.get(row.id) ?? [],
      stockMoves: movementsById.get(row.id) ?? [],
    })),
    ...purchaseRows.map((row) => ({
      id: row.id,
      invoice: row.invoiceNumber,
      type: "purchase" as const,
      storeId: row.storeSlug,
      store: row.storeName,
      party: row.party,
      date: row.purchaseDate.toISOString(),
      dateLabel: formatDateLabel(row.purchaseDate),
      paymentMethod: row.paymentMethod,
      status: "received" as const,
      discount: 0,
      total: Number(row.totalAmount),
      items: purchaseItemsById.get(row.id) ?? [],
      stockMoves: movementsById.get(row.id) ?? [],
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  return {
    stores: storeRows.map((store) => ({ id: store.slug, name: store.name })),
    transactions: transactions.slice(0, RECENT_LIMIT),
    checkedAt: new Date().toISOString(),
  };
}
