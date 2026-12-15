import { z } from "zod";
import { isValidPhone } from "@/lib/phone";
import { MIN_MANUAL_PRICE } from "@/lib/pricing";

const phoneSchema = z
  .string()
  .trim()
  .min(8)
  .max(30)
  .refine(isValidPhone, "Nomor WhatsApp tidak valid.");

const orderNumberSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^DG-\d{8}-[A-Z0-9]{8}$/, "Kode pesanan tidak valid.");

export const orderProofSchema = z
  .object({
    name: z.string().trim().min(1).max(160),
    type: z.enum(["image/jpeg", "image/png", "image/webp", "application/pdf"]),
    dataBase64: z.string().min(1).max(4_000_000),
  })
  .strict();

const orderItemSchema = z
  .object({
    productId: z.uuid(),
    qty: z
      .number()
      .finite()
      .min(1)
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

export const createOrderSchema = z
  .object({
    customerName: z.string().trim().min(1).max(120),
    customerPhone: phoneSchema,
    customerAddress: z.string().trim().max(500).optional().default(""),
    notes: z.string().trim().max(1_000).optional().default(""),
    fulfillmentMethod: z.enum(["pickup", "delivery"]),
    paymentMethod: z.enum(["transfer", "cash", "qris"]),
    items: z.array(orderItemSchema).min(1).max(50),
    proof: orderProofSchema.optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      value.fulfillmentMethod === "delivery" &&
      value.customerAddress.length < 5
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["customerAddress"],
        message: "Alamat pengiriman wajib diisi.",
      });
    }
  });

export const lookupOrderSchema = z
  .object({
    orderNumber: orderNumberSchema,
    phone: phoneSchema,
  })
  .strict();

export const attachOrderProofSchema = z
  .object({
    orderNumber: orderNumberSchema,
    phone: phoneSchema,
    proof: orderProofSchema,
  })
  .strict();

export const updateOrderSchema = z
  .object({
    action: z.enum([
      "confirm-payment",
      "mark-ready",
      "mark-completed",
      "cancel",
    ]),
    reason: z.string().trim().max(500).optional().default(""),
  })
  .strict();

export const orderIdSchema = z.uuid();

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type LookupOrderInput = z.infer<typeof lookupOrderSchema>;
export type AttachOrderProofInput = z.infer<typeof attachOrderProofSchema>;
export type UpdateOrderInput = z.infer<typeof updateOrderSchema>;
export type OrderProofInput = z.infer<typeof orderProofSchema>;
