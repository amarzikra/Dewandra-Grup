import test from "node:test";
import assert from "node:assert/strict";

import {
  cosineSimilarity,
  evaluateMatches,
  normalizeVector,
  rankProducts,
} from "../src/features/sunlit/vision/matcher.js";
import { createRecognitionTracker } from "../src/features/sunlit/vision/tracker.js";

test("normalisasi vektor menghasilkan panjang satu", () => {
  const normalized = normalizeVector([3, 4]);
  assert.ok(Math.abs(normalized[0] - 0.6) < 1e-6);
  assert.ok(Math.abs(normalized[1] - 0.8) < 1e-6);
  assert.deepEqual(Array.from(normalizeVector([0, 0])), [0, 0]);
});

test("kemiripan kosinus membedakan arah vektor", () => {
  assert.ok(Math.abs(cosineSimilarity([1, 0], [1, 0]) - 1) < 1e-6);
  assert.ok(Math.abs(cosineSimilarity([1, 0], [0, 1])) < 1e-6);
  assert.equal(cosineSimilarity([1, 0], [1, 0, 0]), -1);
});

test("peringkat memakai kemiripan tertinggi antar contoh", () => {
  const index = [
    {
      productId: "a",
      vectors: [new Float32Array([0, 1]), new Float32Array([0.9, 0.1])],
    },
    { productId: "b", vectors: [new Float32Array([1, 0])] },
  ];
  const ranked = rankProducts(new Float32Array([1, 0]), index);
  assert.equal(ranked[0].productId, "b");
  assert.ok(ranked[0].score > 0.99);
  assert.equal(rankProducts(new Float32Array([1, 0]), index, 1).length, 1);
});

test("evaluasi memisahkan auto, kandidat, dan tidak dikenal", () => {
  assert.equal(
    evaluateMatches([
      { productId: "a", score: 0.91 },
      { productId: "b", score: 0.7 },
    ]).decision,
    "auto",
  );
  assert.equal(
    evaluateMatches([
      { productId: "a", score: 0.91 },
      { productId: "b", score: 0.86 },
    ]).decision,
    "candidate",
  );
  assert.equal(
    evaluateMatches([{ productId: "a", score: 0.65 }]).decision,
    "candidate",
  );
  assert.equal(
    evaluateMatches([{ productId: "a", score: 0.4 }]).decision,
    "unknown",
  );
});

test("pelacak menunggu dua sampel stabil dan menahan duplikat", () => {
  const tracker = createRecognitionTracker();
  const decision = { decision: "auto", productId: "p1", score: 0.9, margin: 0.2 };
  assert.equal(tracker.update(decision, 0).add, false);
  assert.equal(tracker.update(decision, 400).add, true);
  assert.equal(tracker.update(decision, 800).blocked, true);
  assert.equal(tracker.update(decision, 2200).blocked, true);
  assert.equal(tracker.update(decision, 4500).add, true);
});

test("pelacak menahan kandidat dan menandai tidak dikenal", () => {
  const tracker = createRecognitionTracker();
  const candidate = { decision: "candidate", productId: "p1", score: 0.7 };
  assert.equal(tracker.update(candidate, 0).candidates, true);
  assert.equal(tracker.update(candidate, 500).candidates, false);
  assert.equal(tracker.update(candidate, 4100).candidates, true);
  tracker.reset();
  const unknown = { decision: "unknown", candidates: [] };
  assert.equal(tracker.update(unknown, 0).unknown, false);
  assert.equal(tracker.update(unknown, 3100).unknown, true);
});

test("pelacak mengabaikan pengenalan visual setelah barcode ditambahkan", () => {
  const tracker = createRecognitionTracker();
  tracker.noteAdded("p1", 1000);
  const decision = { decision: "auto", productId: "p1", score: 0.95, margin: 0.3 };
  assert.equal(tracker.update(decision, 1200).blocked, true);
  assert.equal(tracker.update(decision, 2000).blocked, true);
});
