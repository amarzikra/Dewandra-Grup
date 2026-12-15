import {
  ADD_COOLDOWN_MS,
  CANDIDATE_REPEAT_MS,
  SAME_PRODUCT_BLOCK_MS,
  STABLE_SAMPLES,
  UNKNOWN_AFTER_MS,
} from "./config.js";

export function createRecognitionTracker(settings = {}) {
  const config = {
    stableSamples: settings.stableSamples ?? STABLE_SAMPLES,
    addCooldownMs: settings.addCooldownMs ?? ADD_COOLDOWN_MS,
    sameProductBlockMs: settings.sameProductBlockMs ?? SAME_PRODUCT_BLOCK_MS,
    candidateRepeatMs: settings.candidateRepeatMs ?? CANDIDATE_REPEAT_MS,
    unknownAfterMs: settings.unknownAfterMs ?? UNKNOWN_AFTER_MS,
  };
  let streakId = null;
  let streak = 0;
  let lastAdded = null;
  let blocked = null;
  let candidateAt = -Infinity;
  let unknownSince = null;

  function reset() {
    streakId = null;
    streak = 0;
    lastAdded = null;
    blocked = null;
    candidateAt = -Infinity;
    unknownSince = null;
  }

  function noteAdded(productId, now) {
    lastAdded = { productId, time: now };
    blocked = { productId, until: now + config.sameProductBlockMs };
    streakId = null;
    streak = 0;
    candidateAt = now;
    unknownSince = 0;
  }

  function update(decision, now) {
    const actions = { add: false, candidates: false, unknown: false, blocked: false };
    if (decision.decision === "auto") {
      const productId = decision.productId;
      if (streakId === productId) streak += 1;
      else {
        streakId = productId;
        streak = 1;
      }
      const stillBlocked =
        (blocked && blocked.productId === productId && now < blocked.until) ||
        (lastAdded && now - lastAdded.time < config.addCooldownMs);
      if (stillBlocked) {
        actions.blocked = true;
        return actions;
      }
      if (streak >= config.stableSamples) {
        actions.add = true;
        noteAdded(productId, now);
      }
      unknownSince = 0;
      return actions;
    }

    streakId = null;
    streak = 0;
    if (decision.decision === "candidate") {
      unknownSince = 0;
      if (now - candidateAt >= config.candidateRepeatMs) {
        actions.candidates = true;
        candidateAt = now;
      }
      return actions;
    }

    if (unknownSince === null) unknownSince = now;
    if (now - unknownSince >= config.unknownAfterMs) {
      actions.unknown = true;
      unknownSince = 0;
    }
    return actions;
  }

  return { update, noteAdded, reset };
}
