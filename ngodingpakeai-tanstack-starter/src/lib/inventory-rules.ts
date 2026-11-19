const STORE_CODE_BY_CATEGORY: Record<string, string> = {
  pupuk: "PPK",
  bangunan: "BGN",
  atk: "ATK",
  listrik: "LSK",
  furniture: "FRN",
};

const UNIT_ALIASES: Record<string, string> = {
  buah: "pcs",
  botol: "botol",
  g: "g",
  gram: "g",
  gr: "g",
  gsm: "g",
  kaleng: "pail",
  karung: "sak",
  kg: "kg",
  l: "liter",
  liter: "liter",
  m: "meter",
  m2: "m2",
  m3: "m3",
  meter: "meter",
  ml: "ml",
  pail: "pail",
  pcs: "pcs",
  piece: "pcs",
  rim: "rim",
  roll: "roll",
  sak: "sak",
  unit: "pcs",
  w: "w",
  watt: "w",
};

const SIZE_PATTERN =
  /(\d+(?:[.,]\d+)?(?:\s*x\s*\d+(?:[.,]\d+)?)?)\s*(kg|gram|gr|g|gsm|mm|cm|meter|m3|m2|ml|liter|l|watt|w|m)\b/gi;

export function normalizeUnit(unit: string) {
  return UNIT_ALIASES[unit.trim().toLowerCase()] ?? unit.trim().toLowerCase();
}

export function suggestInventoryStoreCode(category: string, slug = "") {
  return (
    STORE_CODE_BY_CATEGORY[category.trim().toLowerCase()] ??
    STORE_CODE_BY_CATEGORY[slug.trim().toLowerCase()] ??
    null
  );
}

function normalizeSize(value: string, unit: string) {
  const amount = value.replace(",", ".").replace(/\s+/g, "");
  return `${amount}${normalizeUnit(unit)}`;
}

function extractSizes(name: string) {
  const sizes = new Set<string>();
  for (const match of name.matchAll(SIZE_PATTERN)) {
    sizes.add(normalizeSize(match[1], match[2]));
  }
  return sizes;
}

function isSubset(left: Set<string>, right: Set<string>) {
  if (left.size === 0) return true;
  for (const value of left) if (!right.has(value)) return false;
  return true;
}

const UNIT_TOKENS = new Set([
  "buah",
  "g",
  "gram",
  "gr",
  "gsm",
  "kg",
  "l",
  "liter",
  "m",
  "m2",
  "m3",
  "meter",
  "ml",
  "pcs",
  "rim",
  "roll",
  "sak",
  "unit",
  "w",
  "watt",
]);

function tokenize(name: string) {
  return new Set(
    name
      .toLowerCase()
      .replace(/(\d)[.,](\d)/g, "$1.$2")
      .replace(/[^a-z0-9.]+/g, " ")
      .split(/\s+/)
      .filter(
        (token) =>
          token.length > 0 &&
          !/^\d+(?:\.\d+)?$/.test(token) &&
          !UNIT_TOKENS.has(token),
      ),
  );
}

function jaccard(left: Set<string>, right: Set<string>) {
  if (left.size === 0 && right.size === 0) return 1;
  let intersection = 0;
  for (const value of left) if (right.has(value)) intersection += 1;
  return intersection / (left.size + right.size - intersection);
}

function skuSuffix(sku: string) {
  return sku.match(/(\d+)$/)?.[1] ?? "";
}

export type ProductSuggestion = {
  inventoryProductId: string;
  score: number;
  reason: string;
  conversionFactor: number | null;
};

export function suggestInventoryProduct(input: {
  name: string;
  sku: string;
  unit: string;
  candidates: {
    id: string;
    name: string;
    sku: string;
    unit: string;
  }[];
}) {
  const sourceSizes = extractSizes(input.name);
  const sourceTokens = tokenize(input.name);
  let best: ProductSuggestion | null = null;

  for (const candidate of input.candidates) {
    const candidateSizes = extractSizes(candidate.name);
    if (
      sourceSizes.size > 0 &&
      candidateSizes.size > 0 &&
      !isSubset(sourceSizes, candidateSizes) &&
      !isSubset(candidateSizes, sourceSizes)
    ) {
      continue;
    }

    const nameScore = jaccard(sourceTokens, tokenize(candidate.name));
    const skuScore =
      skuSuffix(input.sku).length > 0 &&
      skuSuffix(input.sku) === skuSuffix(candidate.sku)
        ? 1
        : 0;
    const unitScore =
      normalizeUnit(input.unit) === normalizeUnit(candidate.unit) ? 1 : 0;
    const score = Math.min(
      1,
      nameScore * 0.68 + skuScore * 0.2 + unitScore * 0.12,
    );
    if (score < 0.55) continue;

    const suggestion: ProductSuggestion = {
      inventoryProductId: candidate.id,
      score,
      reason:
        skuScore > 0 && nameScore >= 0.5
          ? "SKU dan nama mirip"
          : "Nama dan ukuran mirip",
      conversionFactor: suggestConversionFactor({
        productUnit: input.unit,
        inventoryUnit: candidate.unit,
        inventoryName: candidate.name,
      }),
    };
    if (!best || suggestion.score > best.score) best = suggestion;
  }

  return best;
}

export function suggestConversionFactor(input: {
  productUnit: string;
  inventoryUnit: string;
  inventoryName: string;
}) {
  const productUnit = normalizeUnit(input.productUnit);
  const inventoryUnit = normalizeUnit(input.inventoryUnit);
  if (productUnit === inventoryUnit) return 1;

  if (productUnit === "meter" && inventoryUnit === "roll") {
    for (const match of input.inventoryName.matchAll(SIZE_PATTERN)) {
      if (normalizeUnit(match[2]) !== "meter") continue;
      const amount = Number(match[1].replace(",", "."));
      if (Number.isFinite(amount) && amount > 0) return amount;
    }
  }

  return null;
}

export function unitConversionError(
  productUnit: string,
  inventoryUnit: string,
  conversionFactor: number | undefined,
) {
  const sameUnit = normalizeUnit(productUnit) === normalizeUnit(inventoryUnit);
  if (sameUnit) {
    if (conversionFactor !== undefined && conversionFactor !== 1)
      return "Satuan sama, faktor konversi harus 1.";
    return null;
  }
  if (conversionFactor === undefined || conversionFactor === 1)
    return `Satuan berbeda (${productUnit} vs ${inventoryUnit}). Isi faktor konversi yang benar.`;
  return null;
}
export function toProductUnits(stock: number, conversionFactor: number) {
  if (!Number.isFinite(stock) || !Number.isFinite(conversionFactor)) return 0;
  if (conversionFactor <= 0) return 0;
  return Math.max(0, Math.floor(stock * conversionFactor * 100) / 100);
}

export function toStockUnits(quantity: number, conversionFactor: number) {
  if (!Number.isFinite(quantity) || !Number.isFinite(conversionFactor))
    return 0;
  if (conversionFactor <= 0) return 0;
  return Math.max(0, quantity / conversionFactor);
}

export function toStockQuantity(quantity: number, conversionFactor: number) {
  const value = toStockUnits(quantity, conversionFactor);
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value * 100) / 100;
}
