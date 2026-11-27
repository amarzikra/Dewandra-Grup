import { z } from "zod";

export const createUserSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    email: z.email().max(160),
    password: z.string().min(8).max(128),
    role: z.enum(["admin", "user"]),
    storeId: z.uuid().nullable(),
  })
  .strict();

export const setUserActiveSchema = z
  .object({
    active: z.boolean(),
  })
  .strict();

export type CreateUserInput = z.infer<typeof createUserSchema>;
