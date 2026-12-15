export const MIN_MANUAL_PRICE = 1;

export function hasValidManualPrice(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= MIN_MANUAL_PRICE
  );
}

export function hasValidLineQty(value: number, allowsFraction: boolean) {
  if (!Number.isFinite(value) || value <= 0 || value > 999) return false;
  if (allowsFraction) return Math.round(value * 1000) === value * 1000;
  return Number.isInteger(value);
}
