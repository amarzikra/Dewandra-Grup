import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeProductName,
  parsePrice,
  productKeyForPhoto,
} from "../src/lib/product-import.ts";

test("normalizes product names for matching", () => {
  assert.equal(normalizeProductName("  KCL plastik \n"), "kcl plastik");
  assert.equal(normalizeProductName("NPK-PAK_TANI  12"), "npk pak tani 12");
});

test("maps photo file names to product names", () => {
  assert.equal(productKeyForPhoto("NITREA-UREA-50-KG.png"), "urea");
  assert.equal(productKeyForPhoto("kcl.webp"), "kcl");
});

test("parses Excel price cells", () => {
  assert.equal(parsePrice(680000), 680000);
  assert.equal(parsePrice("680000"), 680000);
  assert.equal(parsePrice("Rp 1.250.000"), 1250000);
  assert.equal(parsePrice(""), 0);
});
