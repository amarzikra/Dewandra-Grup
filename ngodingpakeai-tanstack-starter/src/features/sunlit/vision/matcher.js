import {
  AUTO_ADD_MIN_MARGIN,
  AUTO_ADD_MIN_SCORE,
  CANDIDATE_MIN_SCORE,
  MAX_CANDIDATES,
} from "./config.js";

export function normalizeVector(input) {
  const output = new Float32Array(input.length);
  let sum = 0;
  for (let index = 0; index < input.length; index += 1) {
    sum += input[index] * input[index];
  }
  const magnitude = Math.sqrt(sum);
  if (!Number.isFinite(magnitude) || magnitude === 0) return output;
  for (let index = 0; index < input.length; index += 1) {
    output[index] = input[index] / magnitude;
  }
  return output;
}

export function cosineSimilarity(left, right) {
  if (!left || !right || left.length !== right.length) return -1;
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (let index = 0; index < left.length; index += 1) {
    dot += left[index] * right[index];
    leftNorm += left[index] * left[index];
    rightNorm += right[index] * right[index];
  }
  if (leftNorm === 0 || rightNorm === 0) return -1;
  return dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm));
}

export function rankProducts(query, indexItems, limit = MAX_CANDIDATES) {
  if (!query || !Array.isArray(indexItems)) return [];
  const scored = [];
  for (const item of indexItems) {
    let best = -1;
    for (const vector of item.vectors) {
      const score = cosineSimilarity(query, vector);
      if (score > best) best = score;
    }
    if (best >= 0) scored.push({ productId: item.productId, score: best });
  }
  scored.sort((left, right) => right.score - left.score);
  return scored.slice(0, limit);
}

export function evaluateMatches(matches, settings = {}) {
  const autoScore = settings.autoScore ?? AUTO_ADD_MIN_SCORE;
  const autoMargin = settings.autoMargin ?? AUTO_ADD_MIN_MARGIN;
  const candidateScore = settings.candidateScore ?? CANDIDATE_MIN_SCORE;
  const top = matches[0];
  if (!top) return { decision: "unknown", candidates: [] };
  const second = matches[1];
  const margin = second ? top.score - second.score : 1;
  const result = {
    decision: "unknown",
    productId: top.productId,
    score: top.score,
    margin,
    candidates: matches,
  };
  if (top.score >= autoScore && margin >= autoMargin) {
    return { ...result, decision: "auto" };
  }
  if (top.score >= candidateScore) {
    return { ...result, decision: "candidate" };
  }
  return { ...result, candidates: [] };
}
