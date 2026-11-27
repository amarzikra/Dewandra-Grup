import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db/index.server";
import { products, saleItems, sales, stores } from "@/db/schema";
import { ApiError } from "@/lib/api-error";
import { deductInventoryStock } from "@/lib/inventory-client.server";
import type { InventoryStockChangeInput } from "@/lib/inventory-types";
import {
  resolveOrderStockItems,
  toInventoryApiError,
  toStockChangeItems,
} from "@/services/order-inventory.service.server";
import type { CreateSaleInput } from "@/validators/sales";
import { assertStoreAllowed, type StoreScope } from "@/lib/store-access.server";

type SalePaymentMethod = "cash" | "transfer" | "qris";

export type SaleView = {
  id: string;
  invoiceNumber: string;
  storeName: string;
  cashierName: string;
  saleDate: Date;
  totalAmount: number;
  paymentMethod: SalePaymentMethod;
  amountPaid: number;
  changeAmount: number;
  items: {
    productId: string;
    productName: string;
    qty: number;
    unit: string;
    unitPrice: number;
    subtotal: number;
  }[];
};

function toMoney(value: number) {
  return value.toFixed(2);
}

function invoiceDate() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(new Date())
    .replaceAll("-", "");
}

function isUniqueViolation(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "23505"
  );
}

async function getSaleView(
  saleId: string,
  userId: string | null,
  cashierName: string,
) {
  const [sale] = await db
    .select({
      id: sales.id,
      userId: sales.userId,
      invoiceNumber: sales.invoiceNumber,
      storeName: stores.name,
      saleDate: sales.saleDate,
      totalAmount: sales.totalAmount,
      paymentMethod: sales.paymentMethod,
      amountPaid: sales.amountPaid,
      changeAmount: sales.changeAmount,
    })
    .from(sales)
    .innerJoin(stores, eq(sales.storeId, stores.id))
    .where(eq(sales.id, saleId))
    .limit(1);
  if (!sale) return null;
  if (sale.userId !== userId)
    throw new ApiError(
      409,
      "REQUEST_CONFLICT",
      "Nomor transaksi ini sudah dipakai.",
    );

  const items = await db
    .select({
      productId: saleItems.productId,
      productName: saleItems.productName,
      qty: saleItems.qty,
      unit: saleItems.unit,
      unitPrice: saleItems.sellPrice,
      subtotal: saleItems.subtotal,
    })
    .from(saleItems)
    .where(eq(saleItems.saleId, saleId))
    .orderBy(asc(saleItems.productName), asc(saleItems.id));

  return {
    id: sale.id,
    invoiceNumber: sale.invoiceNumber,
    storeName: sale.storeName,
    cashierName,
    saleDate: sale.saleDate,
    totalAmount: Number(sale.totalAmount),
    paymentMethod: sale.paymentMethod,
    amountPaid: Number(sale.amountPaid),
    changeAmount: Number(sale.changeAmount),
    items: items.map((item) => ({
      ...item,
      unitPrice: Number(item.unitPrice),
      subtotal: Number(item.subtotal),
    })),
  } satisfies SaleView;
}

export async function createSale(
  userId: string | null,
  cashierName: string,
  input: CreateSaleInput,
  scope: StoreScope,
): Promise<SaleView> {
  assertStoreAllowed(scope, input.storeId);
  const existing = await getSaleView(input.requestId, userId, cashierName);
  if (existing) return existing;

  const productIds = input.items.map((item) => item.productId);
  const productRows = await db
    .select({
      id: products.id,
      name: products.name,
      unit: products.unit,
      price: products.sellPrice,
    })
    .from(products)
    .where(
      and(
        inArray(products.id, productIds),
        eq(products.storeId, input.storeId),
        eq(products.isActive, true),
      ),
    );
  if (productRows.length !== productIds.length)
    throw new ApiError(
      422,
      "PRODUCT_UNAVAILABLE",
      "Salah satu barang tidak tersedia di toko ini.",
    );

  const productById = new Map(
    productRows.map((product) => [product.id, product]),
  );
  const lines = input.items.map((item) => {
    const product = productById.get(item.productId);
    if (!product)
      throw new ApiError(
        422,
        "PRODUCT_UNAVAILABLE",
        "Salah satu barang tidak tersedia di toko ini.",
      );
    const unitPrice = Number(product.price);
    return {
      productId: product.id,
      productName: product.name,
      unit: product.unit,
      qty: item.qty,
      unitPrice,
      subtotal: unitPrice * item.qty,
    };
  });
  const total = lines.reduce((sum, line) => sum + line.subtotal, 0);
  if (total <= 0)
    throw new ApiError(
      422,
      "INVALID_TOTAL",
      "Total transaksi harus lebih dari nol.",
    );

  const paid = input.paymentMethod === "cash" ? input.amountPaid : total;
  if (input.paymentMethod === "cash" && paid < total)
    throw new ApiError(
      422,
      "INSUFFICIENT_PAYMENT",
      "Uang diterima belum menutup total transaksi.",
    );
  const changeAmount = Math.max(0, paid - total);

  const resolvedItems = await resolveOrderStockItems(
    lines.map((line) => ({
      productId: line.productId,
      qty: line.qty,
      productName: line.productName,
      unit: line.unit,
    })),
  );
  const invoiceNumber = `INV-${invoiceDate()}-${input.requestId
    .replaceAll("-", "")
    .toUpperCase()}`;
  const stockRequest: InventoryStockChangeInput = {
    orderId: input.requestId,
    orderRef: invoiceNumber,
    note: `Penjualan kasir ${invoiceNumber}`,
    items: toStockChangeItems(resolvedItems),
  };

  try {
    await deductInventoryStock(stockRequest);
  } catch (error) {
    toInventoryApiError(error);
  }

  try {
    await db.transaction(async (tx) => {
      await tx.insert(sales).values({
        id: input.requestId,
        storeId: input.storeId,
        userId,
        invoiceNumber,
        totalAmount: toMoney(total),
        paymentMethod: input.paymentMethod,
        amountPaid: toMoney(paid),
        changeAmount: toMoney(changeAmount),
        status: "paid",
        saleDate: new Date(),
      });
      await tx.insert(saleItems).values(
        lines.map((line) => ({
          saleId: input.requestId,
          productId: line.productId,
          qty: line.qty,
          sellPrice: toMoney(line.unitPrice),
          subtotal: toMoney(line.subtotal),
          productName: line.productName,
          unit: line.unit,
          notes: `Penjualan kasir ${invoiceNumber}`,
        })),
      );
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      const retry = await getSaleView(input.requestId, userId, cashierName);
      if (retry) return retry;
    }
    throw error;
  }

  const sale = await getSaleView(input.requestId, userId, cashierName);
  if (!sale)
    throw new ApiError(
      500,
      "SALE_CREATE_FAILED",
      "Transaksi tersimpan tetapi struk gagal dimuat. Muat ulang halaman.",
    );
  return sale;
}
