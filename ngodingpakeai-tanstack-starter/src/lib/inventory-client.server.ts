import { z } from "zod";
import { env } from "@/lib/env.server";
import type {
  InventoryStockChangeInput,
  InventoryStockChangeResult,
} from "@/lib/inventory-types";

const numberValue = z
  .union([z.number(), z.string()])
  .transform((value) => Number(value))
  .pipe(z.number().finite());

const storeSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  code: z.string(),
});

const productSchema = z.object({
  id: z.uuid(),
  storeId: z.uuid(),
  storeName: z.string(),
  storeCode: z.string(),
  name: z.string(),
  sku: z.string(),
  category: z.string().nullable().optional(),
  unit: z.string(),
  sellingPrice: numberValue,
  currentStock: numberValue,
  minStock: numberValue,
  isActive: z.boolean(),
  updatedAt: z.union([z.string(), z.date()]).optional(),
});

const stockSchema = z.object({
  id: z.uuid(),
  storeId: z.uuid(),
  name: z.string(),
  unit: z.string(),
  currentStock: numberValue,
  isActive: z.boolean(),
  updatedAt: z.union([z.string(), z.date()]).optional(),
});

const stockChangeResultSchema = z.object({
  orderId: z.uuid(),
  orderRef: z.string(),
  action: z.enum(["out", "return_in"]),
  items: z.array(
    z.object({
      productId: z.uuid(),
      productName: z.string(),
      unit: z.string(),
      quantity: numberValue,
      stockBefore: numberValue,
      stockAfter: numberValue,
    }),
  ),
  replayed: z.boolean().optional(),
});

const listSchema = <T extends z.ZodType>(item: T) =>
  z.object({ data: z.array(item) });

const dataSchema = <T extends z.ZodType>(item: T) => z.object({ data: item });

export type InventoryStore = z.infer<typeof storeSchema>;
export type InventoryProduct = z.infer<typeof productSchema>;
export type InventoryStock = z.infer<typeof stockSchema>;

export class InventoryClientError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 502,
  ) {
    super(message);
    this.name = "InventoryClientError";
  }
}

function apiUrl(path: string) {
  return `${env.STOK_API_URL.replace(/\/$/, "")}${path}`;
}

async function request(path: string, init?: RequestInit) {
  if (!env.INVENTORY_API_KEY)
    throw new InventoryClientError(
      "INVENTORY_NOT_CONFIGURED",
      "Integrasi stok belum dikonfigurasi. Isi INVENTORY_API_KEY.",
      503,
    );

  let response: Response;
  try {
    response = await fetch(apiUrl(path), {
      ...init,
      headers: {
        authorization: `Bearer ${env.INVENTORY_API_KEY}`,
        accept: "application/json",
        ...(init?.body ? { "content-type": "application/json" } : {}),
      },
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    throw new InventoryClientError(
      "INVENTORY_UNAVAILABLE",
      "Aplikasi stok tidak dapat dihubungi. Periksa apakah server stok berjalan.",
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new InventoryClientError(
      "INVENTORY_INVALID_RESPONSE",
      "Aplikasi stok mengembalikan respons yang tidak valid.",
    );
  }

  if (!response.ok) {
    const errorPayload = z
      .object({
        error: z.object({ code: z.string(), message: z.string() }),
      })
      .safeParse(payload);
    throw new InventoryClientError(
      errorPayload.success ? errorPayload.data.error.code : "INVENTORY_ERROR",
      errorPayload.success
        ? errorPayload.data.error.message
        : "Aplikasi stok menolak permintaan.",
      response.status >= 500 ? 502 : response.status,
    );
  }

  return payload;
}

export async function fetchInventoryStores() {
  const payload = listSchema(storeSchema).parse(
    await request("/api/integration/stores"),
  );
  return payload.data;
}

export async function fetchInventoryProducts() {
  const payload = listSchema(productSchema).parse(
    await request("/api/integration/products?limit=1000"),
  );
  return payload.data;
}

export async function fetchInventoryStock(ids: string[]) {
  const query = new URLSearchParams({ ids: ids.join(",") });
  const payload = listSchema(stockSchema).parse(
    await request(`/api/integration/stock?${query.toString()}`),
  );
  return payload.data;
}

export async function fetchInventoryCatalog() {
  const [stores, products] = await Promise.all([
    fetchInventoryStores(),
    fetchInventoryProducts(),
  ]);
  return { stores, products };
}

async function changeInventoryStock(
  path: "/api/integration/stock/out" | "/api/integration/stock/return",
  input: InventoryStockChangeInput,
): Promise<InventoryStockChangeResult> {
  const payload = dataSchema(stockChangeResultSchema).parse(
    await request(path, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  );
  return payload.data;
}

export function deductInventoryStock(input: InventoryStockChangeInput) {
  return changeInventoryStock("/api/integration/stock/out", input);
}

export function returnInventoryStock(input: InventoryStockChangeInput) {
  return changeInventoryStock("/api/integration/stock/return", input);
}
