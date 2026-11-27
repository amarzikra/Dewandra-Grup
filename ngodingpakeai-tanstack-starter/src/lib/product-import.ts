const PHOTO_TO_PRODUCT: Record<string, string> = {
  "nitrea urea 50 kg": "urea",
};

export function normalizeProductName(value: string) {
  return value.trim().toLowerCase().replace(/[-_]+/g, " ").replace(/\s+/g, " ");
}

export function productKeyForPhoto(fileName: string) {
  const key = normalizeProductName(
    fileName.replace(/\.(jpg|jpeg|png|webp)$/i, ""),
  );
  return PHOTO_TO_PRODUCT[key] ?? key;
}

export function parsePrice(value: unknown) {
  if (typeof value === "number") return value;
  let text = String(value ?? "").replace(/[^\d.-]/g, "");
  if ((text.match(/\./g) ?? []).length > 1) text = text.replaceAll(".", "");
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : 0;
}
