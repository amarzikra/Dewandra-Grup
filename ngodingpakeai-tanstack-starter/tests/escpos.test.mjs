import test from "node:test";
import assert from "node:assert/strict";

import {
  buildReceiptEscPos,
  RECEIPT_WIDTH,
  toAscii,
  twoColumnLines,
  wrapText,
} from "../src/features/sunlit/escpos.js";

const receipt = {
  title: "Struk Penjualan",
  invoice: "INV-2026-0001",
  dateLabel: "2 Des 2026, 23.30",
  store: "Toko Rezeki Tani",
  partyLabel: "Kasir",
  party: "Dewi",
  paymentLabel: "Tunai",
  items: [
    {
      name: "Pupuk Urea",
      qty: 2,
      price: 75000,
      unit: "karung",
      subtotal: 150000,
    },
    {
      name: "Barang dengan nama yang sangat panjang sekali untuk diuji",
      qty: 1,
      price: 5000,
      unit: "pcs",
      subtotal: 5000,
    },
  ],
  total: 155000,
  paid: 200000,
  change: 45000,
};

test("struk ESC/POS diawali init dan diakhiri potong kertas", () => {
  const bytes = buildReceiptEscPos(receipt);
  assert.deepEqual(Array.from(bytes.slice(0, 2)), [0x1b, 0x40]);
  assert.deepEqual(Array.from(bytes.slice(-4)), [0x1d, 0x56, 0x42, 0x03]);
});

test("struk ESC/POS memuat invoice, item, dan total", () => {
  const text = Buffer.from(buildReceiptEscPos(receipt)).toString("latin1");
  assert.match(text, /INV-2026-0001/);
  assert.match(text, /Pupuk Urea/);
  assert.match(text, /Total/);
  assert.match(text, /Rp 155\.000/);
});

test("struk ESC/POS menampilkan diskon hanya bila diisi", () => {
  const withDiscount = Buffer.from(
    buildReceiptEscPos({
      ...receipt,
      subtotal: 155000,
      discount: 20000,
      total: 135000,
      change: 65000,
    }),
  ).toString("latin1");
  assert.match(withDiscount, /Subtotal/);
  assert.match(withDiscount, /Diskon/);
  assert.match(withDiscount, /-Rp 20\.000/);
  assert.match(withDiscount, /Rp 135\.000/);

  const withoutDiscount = Buffer.from(buildReceiptEscPos(receipt)).toString(
    "latin1",
  );
  assert.doesNotMatch(withoutDiscount, /Diskon/);
  assert.doesNotMatch(withoutDiscount, /Subtotal/);
});

test("baris struk tidak melebihi lebar kertas 80 mm", () => {
  for (const line of wrapText(receipt.items[1].name)) {
    assert.ok(line.length <= RECEIPT_WIDTH);
  }
  const lines = twoColumnLines(
    "Nama barang yang sangat panjang sekali untuk diuji",
    "Rp 5.000",
  );
  for (const line of lines) assert.ok(line.length <= RECEIPT_WIDTH);
  assert.match(lines.at(-1) ?? "", /Rp 5\.000$/);
});

test("karakter unicode disederhanakan ke ASCII untuk printer thermal", () => {
  assert.equal(toAscii("2 × Rp 10.000 – “tes”"), '2 x Rp 10.000 - "tes"');
});

test("logo ESC/POS dicetak sebelum nama Dewandra Grup", () => {
  const text = Buffer.from(buildReceiptEscPos(receipt)).toString("latin1");
  const logoAt = text.indexOf("\x1b*!");
  const nameAt = text.indexOf("DEWANDRA GRUP");
  assert.ok(logoAt >= 0);
  assert.ok(nameAt > logoAt);
});
