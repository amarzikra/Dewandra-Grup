import test from "node:test";
import assert from "node:assert/strict";

import {
  filterRiwayat,
  formatDateLabel,
  periodRange,
} from "../src/lib/riwayat.ts";

function transaction(overrides) {
  return {
    id: "1",
    invoice: "INV-1",
    type: "sale",
    storeId: "pupuk",
    store: "Rezeki Tani",
    party: "Kasir",
    date: "2026-10-26T03:42:00.000Z",
    dateLabel: "26 Okt 2026 · 10.42",
    paymentMethod: "cash",
    status: "paid",
    total: 100000,
    items: [],
    stockMoves: [],
    ...overrides,
  };
}

test("riwayat date label uses Jakarta time", () => {
  assert.equal(
    formatDateLabel(new Date("2026-10-26T03:42:00.000Z")),
    "26 Okt 2026 · 10.42",
  );
});

test("riwayat period ranges use the real current date", () => {
  const now = new Date(2026, 10, 24, 12, 0, 0);
  assert.deepEqual(periodRange("month", now), {
    start: new Date(2026, 10, 1),
    end: new Date(2026, 11, 1),
  });
  assert.deepEqual(periodRange("7", now), {
    start: new Date(2026, 10, 18),
    end: new Date(2026, 10, 25),
  });
  assert.deepEqual(periodRange("30", now), {
    start: new Date(2026, 9, 26),
    end: new Date(2026, 10, 25),
  });
});

test("riwayat filters by type, store, and period", () => {
  const now = new Date(2026, 10, 24, 12, 0, 0);
  const transactions = [
    transaction({ id: "sale-pupuk", date: "2026-11-24T03:00:00.000Z" }),
    transaction({
      id: "purchase-bangunan",
      type: "purchase",
      storeId: "bangunan",
      date: "2026-11-23T03:00:00.000Z",
    }),
    transaction({ id: "old-sale", date: "2026-09-01T03:00:00.000Z" }),
  ];

  assert.deepEqual(
    filterRiwayat(
      transactions,
      { type: "all", storeId: "all", period: "month" },
      now,
    ).map((item) => item.id),
    ["sale-pupuk", "purchase-bangunan"],
  );
  assert.deepEqual(
    filterRiwayat(
      transactions,
      { type: "sale", storeId: "pupuk", period: "month" },
      now,
    ).map((item) => item.id),
    ["sale-pupuk"],
  );
  assert.deepEqual(
    filterRiwayat(
      transactions,
      { type: "purchase", storeId: "pupuk", period: "month" },
      now,
    ).map((item) => item.id),
    [],
  );
});
