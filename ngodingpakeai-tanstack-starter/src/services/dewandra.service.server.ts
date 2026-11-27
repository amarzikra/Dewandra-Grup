import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db/index.server";
import {
  contactMessages,
  products,
  purchases,
  sales,
  stores,
  suppliers,
} from "@/db/schema";
import { toProductUnits } from "@/lib/inventory-rules";
import type { CreateContactInput } from "@/validators/dewandra";
import { getInventorySnapshot } from "@/services/inventory.service.server";
import type { StoreScope } from "@/lib/store-access.server";

const CATEGORY_LABELS: Record<string, string> = {
  pupuk: "Pupuk & pertanian",
  bangunan: "Material bangunan",
  atk: "Alat tulis kantor",
  listrik: "Peralatan listrik",
  furniture: "Mebel & interior",
};

const CATEGORY_ICONS: Record<string, string> = {
  pupuk: "lucide:sprout",
  bangunan: "lucide:hammer",
  atk: "lucide:pencil",
  listrik: "lucide:plug",
  furniture: "lucide:sofa",
};

function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function buildMonths() {
  const now = new Date();
  return Array.from({ length: 6 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1);
    return {
      key: monthKey(date),
      short: date.toLocaleDateString("id-ID", { month: "short" }),
      long: date.toLocaleDateString("id-ID", {
        month: "long",
        year: "numeric",
      }),
      year: date.getFullYear(),
    };
  });
}

export async function getCatalogData(scope: StoreScope | null = null) {
  const storeRows = await db
    .select({
      id: stores.id,
      name: stores.name,
      slug: stores.slug,
      category: stores.category,
    })
    .from(stores)
    .where(
      and(
        eq(stores.isActive, true),
        scope?.storeIds ? inArray(stores.id, scope.storeIds) : undefined,
      ),
    )
    .orderBy(asc(stores.name));
  const productRows = await db
    .select({
      id: products.id,
      storeId: products.storeId,
      store: stores.name,
      storeSlug: stores.slug,
      storeCategory: stores.category,
      name: products.name,
      sku: products.sku,
      barcode: products.barcode,
      price: products.sellPrice,
      unit: products.unit,
      stock: products.stockCurrent,
      minStock: products.stockMin,
      description: products.description,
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
    .orderBy(asc(stores.name), asc(products.name));
  const inventory = await getInventorySnapshot(scope);

  return {
    stores: storeRows.map((store) => ({
      id: store.id,
      name: store.name,
      slug: store.slug,
      category: store.category,
    })),
    products: productRows.map((product) => {
      const link = inventory.byProductId.get(product.id);
      return {
        ...product,
        price: Number(product.price),
        description: product.description || "",
        stock: link
          ? toProductUnits(link.availableStock, link.conversionFactor)
          : 0,
        minStock: link
          ? Math.max(
              0,
              Math.ceil(link.availableMinStock * link.conversionFactor),
            )
          : product.minStock,
        inventoryLinked: Boolean(link),
        inventorySource: link ? (link.live ? "live" : "cache") : "unlinked",
        inventoryUnit: link?.inventoryUnit ?? null,
        conversionFactor: link?.conversionFactor ?? null,
        inventorySyncedAt: link?.stockSyncedAt?.toISOString() ?? null,
      };
    }),
    stockSource: inventory.source,
    stockCheckedAt: inventory.checkedAt,
    stockMessage: inventory.message,
  };
}

export async function getStockData(scope: StoreScope | null = null) {
  const [storeRows, productRows, purchaseRows, supplierRows, inventory] =
    await Promise.all([
      db
        .select({
          id: stores.id,
          name: stores.name,
          slug: stores.slug,
          category: stores.category,
        })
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
          id: products.id,
          storeId: products.storeId,
          store: stores.name,
          storeSlug: stores.slug,
          name: products.name,
          sku: products.sku,
          barcode: products.barcode,
          unit: products.unit,
          sellPrice: products.sellPrice,
          buyPrice: products.buyPrice,
          stock: products.stockCurrent,
          minStock: products.stockMin,
        })
        .from(products)
        .innerJoin(stores, eq(products.storeId, stores.id))
        .where(
          and(
            eq(products.isActive, true),
            scope?.storeIds
              ? inArray(products.storeId, scope.storeIds)
              : undefined,
          ),
        )
        .orderBy(asc(stores.name), asc(products.name)),
      db
        .select({
          id: purchases.id,
          invoiceNumber: purchases.invoiceNumber,
          storeId: purchases.storeId,
          store: stores.name,
          storeSlug: stores.slug,
          supplier: suppliers.name,
          purchaseDate: purchases.purchaseDate,
          totalAmount: purchases.totalAmount,
          paymentMethod: purchases.paymentMethod,
          notes: purchases.notes,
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
        .limit(50),
      db
        .select({
          id: suppliers.id,
          storeId: suppliers.storeId,
          store: stores.name,
          storeSlug: stores.slug,
          name: suppliers.name,
          phone: suppliers.phone,
          address: suppliers.address,
          isActive: suppliers.isActive,
        })
        .from(suppliers)
        .innerJoin(stores, eq(suppliers.storeId, stores.id))
        .where(
          scope?.storeIds
            ? inArray(suppliers.storeId, scope.storeIds)
            : undefined,
        )
        .orderBy(asc(stores.name), asc(suppliers.name)),
      getInventorySnapshot(scope),
    ]);

  return {
    stores: storeRows,
    products: productRows.map((product) => {
      const link = inventory.byProductId.get(product.id);
      return {
        ...product,
        sellPrice: Number(product.sellPrice),
        buyPrice: Number(product.buyPrice),
        stock: link
          ? toProductUnits(link.availableStock, link.conversionFactor)
          : 0,
        minStock: link
          ? Math.max(
              0,
              Math.ceil(link.availableMinStock * link.conversionFactor),
            )
          : product.minStock,
        inventoryLinked: Boolean(link),
        inventorySource: link ? (link.live ? "live" : "cache") : "unlinked",
        inventoryUnit: link?.inventoryUnit ?? null,
        conversionFactor: link?.conversionFactor ?? null,
        inventorySyncedAt: link?.stockSyncedAt?.toISOString() ?? null,
      };
    }),
    purchases: purchaseRows.map((purchase) => ({
      ...purchase,
      date: purchase.purchaseDate.toISOString(),
      totalAmount: Number(purchase.totalAmount),
    })),
    suppliers: supplierRows,
    stockSource: inventory.source,
    stockCheckedAt: inventory.checkedAt,
    stockMessage: inventory.message,
  };
}

export async function getDashboardData(scope: StoreScope | null = null) {
  const [storeRows, productRows, saleRows, purchaseRows, stockSnapshot] =
    await Promise.all([
      db
        .select()
        .from(stores)
        .where(
          and(
            eq(stores.isActive, true),
            scope?.storeIds ? inArray(stores.id, scope.storeIds) : undefined,
          ),
        ),
      db
        .select()
        .from(products)
        .where(
          and(
            eq(products.isActive, true),
            scope?.storeIds
              ? inArray(products.storeId, scope.storeIds)
              : undefined,
          ),
        ),
      db
        .select()
        .from(sales)
        .where(
          scope?.storeIds ? inArray(sales.storeId, scope.storeIds) : undefined,
        ),
      db
        .select()
        .from(purchases)
        .where(
          scope?.storeIds
            ? inArray(purchases.storeId, scope.storeIds)
            : undefined,
        ),
      getInventorySnapshot(scope),
    ]);

  const months = buildMonths();
  const storeData = storeRows.map((store) => {
    const storeProducts = productRows.filter(
      (product) => product.storeId === store.id,
    );
    const storeSales = saleRows.filter(
      (sale) => sale.storeId === store.id && sale.status === "paid",
    );
    const storePurchases = purchaseRows.filter(
      (purchase) => purchase.storeId === store.id,
    );
    const linkedProducts = storeProducts.filter((product) =>
      stockSnapshot.byProductId.has(product.id),
    );
    let inventoryValue = 0;
    let lowStock = 0;
    for (const product of linkedProducts) {
      const link = stockSnapshot.byProductId.get(product.id);
      if (!link) continue;
      const stock = toProductUnits(link.availableStock, link.conversionFactor);
      const minStock = Math.ceil(
        link.availableMinStock * link.conversionFactor,
      );
      inventoryValue += stock * Number(product.buyPrice);
      if (stock <= minStock) lowStock += 1;
    }
    const unlinkedProducts = storeProducts.length - linkedProducts.length;
    const salesByMonth = months.map(
      (month) =>
        storeSales
          .filter((sale) => monthKey(sale.saleDate) === month.key)
          .reduce((sum, sale) => sum + Number(sale.totalAmount), 0) / 1_000_000,
    );
    const purchasesByMonth = months.map(
      (month) =>
        storePurchases
          .filter((purchase) => monthKey(purchase.purchaseDate) === month.key)
          .reduce((sum, purchase) => sum + Number(purchase.totalAmount), 0) /
        1_000_000,
    );
    const transactionsByMonth = months.map(
      (month) =>
        saleRows.filter(
          (sale) =>
            sale.storeId === store.id && monthKey(sale.saleDate) === month.key,
        ).length +
        purchaseRows.filter(
          (purchase) =>
            purchase.storeId === store.id &&
            monthKey(purchase.purchaseDate) === month.key,
        ).length,
    );

    return {
      id: store.id,
      slug: store.slug,
      name: store.name,
      category: CATEGORY_LABELS[store.category] ?? store.category,
      icon: CATEGORY_ICONS[store.category] ?? "lucide:store",
      sales: salesByMonth,
      purchases: purchasesByMonth,
      transactions: transactionsByMonth,
      inventory: inventoryValue / 1_000_000,
      lowStock,
      linkedProducts: linkedProducts.length,
      unlinkedProducts,
    };
  });

  const currentMonth = months[5];
  const previousMonth = months[4];
  return {
    months: months.map((month) => month.short),
    periods: [
      {
        value: "current",
        label: `Bulan ini - ${currentMonth.short} ${currentMonth.year}`,
        short: currentMonth.long,
        monthIndex: 5,
      },
      {
        value: "previous",
        label: `Bulan lalu - ${previousMonth.short} ${previousMonth.year}`,
        short: previousMonth.long,
        monthIndex: 4,
      },
    ],
    stores: storeData,
    stockSource: stockSnapshot.source,
    stockCheckedAt: stockSnapshot.checkedAt,
    stockMessage: stockSnapshot.message,
  };
}

export async function createContactMessage(input: CreateContactInput) {
  const [row] = await db
    .insert(contactMessages)
    .values({
      name: input.name,
      email: input.email,
      phone: input.phone,
      message: input.message,
    })
    .returning({ id: contactMessages.id });
  return row;
}
