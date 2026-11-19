import { z } from "zod";

const saleItemSchema = z
  .object({
    productId: z.uuid(),
    qty: z.number().int().min(1).max(999),
  })
  .strict();

export const createSaleSchema = z
  .object({
    requestId: z.uuid(),
    storeId: z.uuid(),
    paymentMethod: z.enum(["cash", "transfer"]),
    amountPaid: z.number().finite().min(0).max(999_999_999_999.99).default(0),
    items: z.array(saleItemSchema).min(1).max(50),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      new Set(value.items.map((item) => item.productId)).size !==
      value.items.length
    )
      ctx.addIssue({
        code: "custom",
        path: ["items"],
        message: "Barang tidak boleh dikirim dua kali.",
      });
  });

export type CreateSaleInput = z.infer<typeof createSaleSchema>;
