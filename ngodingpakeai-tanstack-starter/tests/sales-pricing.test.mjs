import test from "node:test";
import assert from "node:assert/strict";
import { hasValidLineQty, hasValidManualPrice } from "../src/lib/pricing.ts";

test("accepts integer quantities for whole-unit items", () => {
  assert.equal(hasValidLineQty(2, false), true);
  assert.equal(hasValidLineQty(1.5, false), false);
});

test("accepts kilogram fractions up to three decimals", () => {
  assert.equal(hasValidLineQty(1.5, true), true);
  assert.equal(hasValidLineQty(0.125, true), true);
  assert.equal(hasValidLineQty(1.2345, true), false);
  assert.equal(hasValidLineQty(0, true), false);
});

test("manual prices require at least one rupiah", () => {
  assert.equal(hasValidManualPrice(15000), true);
  assert.equal(hasValidManualPrice(0), false);
});
