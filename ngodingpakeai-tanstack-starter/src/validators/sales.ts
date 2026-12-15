import { z } from "zod";
import { MIN_MANUAL_PRICE } from "@/lib/pricing";

const saleItemSchema = z
  .object({
    productId: z.uuid(),
    unitMode: z.enum(["utama", "eceran"]).default("utama"),
    qty: z
      .number()
      .finite()
      .min(0.001)
      .max(999)
      .refine(
        (value) => Math.round(value * 1000) === value * 1000,
        "Jumlah maksimal tiga angka desimal.",
      ),
    unitPrice: z
      .number()
      .finite()
      .min(MIN_MANUAL_PRICE)
      .max(999_999_999_999.99)
      .optional(),
  })
  .strict();

export const createSaleSchema = z
  .object({
    requestId: z.uuid(),
    storeId: z.uuid(),
    paymentMethod: z.enum(["cash", "transfer"]),
    amountPaid: z.number().finite().min(0).max(999_999_999_999.99).default(0),
    discountAmount: z
      .number()
      .finite()
      .min(0)
      .max(999_999_999_999.99)
      .default(0),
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
