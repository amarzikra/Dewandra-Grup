import { z } from "zod";

export const embeddingVectorSchema = z.array(z.number().finite()).length(1024);

export const saveEmbeddingsSchema = z
  .object({
    vectors: z.array(embeddingVectorSchema).min(1).max(5),
  })
  .strict();

export type SaveEmbeddingsInput = z.infer<typeof saveEmbeddingsSchema>;
