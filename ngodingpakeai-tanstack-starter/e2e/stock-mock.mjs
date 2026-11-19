import http from "node:http";
import { createHash } from "node:crypto";

const port = Number(process.env.PORT || 3102);
const apiKey = process.env.STOCK_MOCK_KEY || "e2e-stock-key-123456";

let stores = [];
let products = [];
let stock = new Map();
let requests = new Map();

function sendJson(response, status, payload) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(payload));
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new Error("invalid JSON"));
      }
    });
    request.on("error", reject);
  });
}

function requestHash(action, input) {
  const items = [...input.items]
    .sort((left, right) => left.productId.localeCompare(right.productId))
    .map((item) => [item.productId, item.quantity]);
  return createHash("sha256")
    .update(JSON.stringify({ action, orderId: input.orderId, items }))
    .digest("hex");
}

function fail(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function validateChange(input) {
  if (
    typeof input?.orderId !== "string" ||
    typeof input?.orderRef !== "string" ||
    input.orderRef.length === 0 ||
    !Array.isArray(input.items) ||
    input.items.length === 0
  )
    throw fail(422, "VALIDATION_ERROR", "Periksa data yang dikirim.");
  for (const item of input.items) {
    if (
      typeof item.productId !== "string" ||
      typeof item.quantity !== "number" ||
      !Number.isFinite(item.quantity) ||
      item.quantity <= 0
    )
      throw fail(422, "VALIDATION_ERROR", "Periksa data barang yang dikirim.");
  }
  if (
    new Set(input.items.map((item) => item.productId)).size !==
    input.items.length
  )
    throw fail(422, "VALIDATION_ERROR", "Barang tidak boleh dikirim dua kali.");
}

function productView(product) {
  const store = stores.find((candidate) => candidate.id === product.storeId);
  const level = stock.get(product.id);
  return {
    id: product.id,
    storeId: product.storeId,
    storeName: store?.name ?? "",
    storeCode: store?.code ?? "",
    name: product.name,
    sku: product.sku,
    category: product.category ?? null,
    unit: product.unit,
    sellingPrice: product.sellingPrice,
    currentStock: level?.currentStock ?? product.currentStock,
    minStock: product.minStock,
    isActive: product.isActive ?? true,
    updatedAt: new Date().toISOString(),
  };
}

function stockView(id) {
  const level = stock.get(id);
  if (!level) return null;
  return { ...level, updatedAt: new Date().toISOString() };
}

function changeStock(action, input) {
  const hash = requestHash(action, input);
  const key = `${action}:${input.orderId}`;
  const existing = requests.get(key);
  if (existing) {
    if (existing.hash !== hash)
      throw fail(
        409,
        "REQUEST_CONFLICT",
        "Isi pesanan berbeda dari permintaan pertama.",
      );
    if (!existing.response)
      throw fail(409, "REQUEST_CONFLICT", "Permintaan masih diproses.");
    return { ...existing.response, replayed: true };
  }

  requests.set(key, { hash, response: null });
  try {
    let result;
    if (action === "return_in") {
      const deduction = requests.get(`out:${input.orderId}`)?.response;
      if (!deduction)
        throw fail(
          409,
          "RETURN_WITHOUT_DEDUCTION",
          "Stok pesanan ini belum pernah dipotong.",
        );
      const deducted = new Map(
        deduction.items.map((item) => [item.productId, item.quantity]),
      );
      const matches =
        deducted.size === input.items.length &&
        input.items.every((item) => {
          const quantity = deducted.get(item.productId);
          return (
            quantity !== undefined &&
            Math.abs(quantity - item.quantity) < 0.0001
          );
        });
      if (!matches)
        throw fail(
          409,
          "RETURN_MISMATCH",
          "Barang tidak sama dengan barang yang dipotong.",
        );
      result = applyChange(action, input, false);
    } else {
      result = applyChange(action, input, true);
    }
    requests.get(key).response = result;
    return result;
  } catch (error) {
    requests.delete(key);
    throw error;
  }
}

function applyChange(action, input, requireActive) {
  const rows = input.items.map((item) => {
    const level = stock.get(item.productId);
    if (!level)
      throw fail(404, "NOT_FOUND", "Sebagian barang tidak ditemukan.");
    const store = stores.find((candidate) => candidate.id === level.storeId);
    if (requireActive && (!level.isActive || !store?.isActive))
      throw fail(404, "NOT_FOUND", "Sebagian barang tidak aktif.");
    return { level, quantity: item.quantity };
  });

  if (action === "out") {
    const shortages = rows.filter(
      ({ level, quantity }) => level.currentStock < quantity,
    );
    if (shortages.length)
      throw fail(409, "INSUFFICIENT_STOCK", "Stok tidak cukup.");
  }

  const items = rows.map(({ level, quantity }) => {
    const stockBefore = level.currentStock;
    const delta = action === "out" ? -quantity : quantity;
    level.currentStock = Math.round((stockBefore + delta) * 100) / 100;
    return {
      productId: level.id,
      productName: level.name,
      unit: level.unit,
      quantity,
      stockBefore,
      stockAfter: level.currentStock,
    };
  });

  return { orderId: input.orderId, orderRef: input.orderRef, action, items };
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://127.0.0.1:${port}`);

  if (url.pathname === "/health") {
    response.writeHead(200);
    response.end("ok");
    return;
  }

  if (url.pathname === "/__reset" && request.method === "POST") {
    try {
      const body = await readBody(request);
      stores = (body.stores ?? []).map((store) => ({
        id: store.id,
        name: store.name,
        code: store.code,
        isActive: store.isActive ?? true,
      }));
      products = body.products ?? [];
      stock = new Map(
        products.map((product) => [
          product.id,
          {
            id: product.id,
            storeId: product.storeId,
            name: product.name,
            unit: product.unit,
            currentStock: product.currentStock,
            isActive: product.isActive ?? true,
          },
        ]),
      );
      requests = new Map();
      sendJson(response, 200, { ok: true });
    } catch {
      sendJson(response, 400, {
        error: { code: "INVALID_JSON", message: "Invalid JSON" },
      });
    }
    return;
  }

  if (!url.pathname.startsWith("/api/integration/")) {
    sendJson(response, 404, {
      error: { code: "NOT_FOUND", message: "Not found" },
    });
    return;
  }

  if (request.headers.authorization !== `Bearer ${apiKey}`) {
    sendJson(response, 401, {
      error: { code: "UNAUTHORIZED", message: "API key tidak valid." },
    });
    return;
  }

  try {
    if (url.pathname === "/api/integration/health") {
      sendJson(response, 200, {
        data: { status: "ok", service: "stok_barang" },
      });
      return;
    }

    if (
      url.pathname === "/api/integration/stores" &&
      request.method === "GET"
    ) {
      sendJson(response, 200, {
        data: stores
          .filter((store) => store.isActive)
          .map(({ id, name, code }) => ({ id, name, code })),
      });
      return;
    }

    if (
      url.pathname === "/api/integration/products" &&
      request.method === "GET"
    ) {
      sendJson(response, 200, { data: products.map(productView) });
      return;
    }

    if (url.pathname === "/api/integration/stock" && request.method === "GET") {
      const ids = (url.searchParams.get("ids") ?? "")
        .split(",")
        .filter(Boolean);
      sendJson(response, 200, {
        data: ids.map(stockView).filter(Boolean),
      });
      return;
    }

    if (
      ["/api/integration/stock/out", "/api/integration/stock/return"].includes(
        url.pathname,
      ) &&
      request.method === "POST"
    ) {
      const input = await readBody(request);
      validateChange(input);
      const action = url.pathname.endsWith("/out") ? "out" : "return_in";
      sendJson(response, 200, { data: changeStock(action, input) });
      return;
    }

    sendJson(response, 404, {
      error: { code: "NOT_FOUND", message: "Not found" },
    });
  } catch (error) {
    sendJson(response, error.status ?? 500, {
      error: {
        code: error.code ?? "INTERNAL_ERROR",
        message: error.message ?? "Unexpected error",
      },
    });
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Stock mock ready on http://127.0.0.1:${port}`);
});

process.on("SIGTERM", () => server.close(() => process.exit(0)));
