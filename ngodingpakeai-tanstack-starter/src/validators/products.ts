import { z } from "zod";

const money = z.number().finite().nonnegative().max(999_999_999_999.99);

export const createProductSchema = z
  .object({
    storeId: z.uuid(),
    name: z.string().trim().min(1).max(160),
    sku: z.string().trim().min(1).max(60),
    barcode: z.string().trim().max(80).optional().default(""),
    unit: z.string().trim().min(1).max(20),
    sellPrice: money,
    buyPrice: money,
    stockCurrent: z.number().finite().min(0).max(10_000_000),
    stockMin: z.number().int().min(0).max(10_000_000),
    description: z.string().trim().max(2_000).optional().default(""),
    imageUrl: z.string().trim().max(500).optional().default(""),
    priceIsManual: z.boolean().optional().default(false),
  })
  .strict();

export const updateProductSchema = createProductSchema
  .partial()
  .extend({ isActive: z.boolean().optional() })
  .strict();

export const productIdSchema = z.uuid();

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
