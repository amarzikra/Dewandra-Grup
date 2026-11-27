import { createFileRoute } from "@tanstack/react-router";
import { readJson, withApiPermission } from "@/lib/api.server";
import { updateProduct } from "@/services/products.service.server";
import { productIdSchema, updateProductSchema } from "@/validators/products";

export const Route = createFileRoute("/api/admin/products/$id")({
  server: {
    handlers: {
      PATCH: ({ request, params }) =>
        withApiPermission(request, { products: ["manage"] }, async () => {
          const id = productIdSchema.parse(params.id);
          const input = updateProductSchema.parse(await readJson(request));
          return Response.json({ data: await updateProduct(id, input) });
        }),
    },
  },
});
