import { z } from "zod";

const conversionFactor = z
  .number()
  .finite()
  .positive()
  .max(1_000_000)
  .optional();

export const inventoryMutationSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("link-store"),
      storeId: z.uuid(),
      inventoryStoreId: z.uuid(),
    })
    .strict(),
  z.object({ action: z.literal("unlink-store"), storeId: z.uuid() }).strict(),
  z
    .object({
      action: z.literal("link-product"),
      productId: z.uuid(),
      inventoryProductId: z.uuid(),
      conversionFactor,
    })
    .strict(),
  z
    .object({ action: z.literal("unlink-product"), productId: z.uuid() })
    .strict(),
  z.object({ action: z.literal("sync") }).strict(),
  z.object({ action: z.literal("link-suggested-products") }).strict(),
]);

export type InventoryMutationInput = z.infer<typeof inventoryMutationSchema>;
