import { createFileRoute } from "@tanstack/react-router";
import { readJson, withApiPermission } from "@/lib/api.server";
import { resolveStoreScope } from "@/lib/store-access.server";
import {
  deleteProductEmbeddings,
  saveProductEmbeddings,
} from "@/services/recognition.service.server";
import { productIdSchema } from "@/validators/products";
import { saveEmbeddingsSchema } from "@/validators/recognition";

export const Route = createFileRoute("/api/admin/products/$id/embeddings")({
  server: {
    handlers: {
      PUT: ({ request, params }) =>
        withApiPermission(request, { products: ["manage"] }, async (session) => {
          const productId = productIdSchema.parse(params.id);
          const input = saveEmbeddingsSchema.parse(await readJson(request));
          const scope = await resolveStoreScope(
            session.user.id,
            session.user.role as string | null,
          );
          return Response.json({
            data: await saveProductEmbeddings(productId, input, scope),
          });
        }),
      DELETE: ({ request, params }) =>
        withApiPermission(request, { products: ["manage"] }, async (session) => {
          const productId = productIdSchema.parse(params.id);
          const scope = await resolveStoreScope(
            session.user.id,
            session.user.role as string | null,
          );
          return Response.json({
            data: await deleteProductEmbeddings(productId, scope),
          });
        }),
    },
  },
});
