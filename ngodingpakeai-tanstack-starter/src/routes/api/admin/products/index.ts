import { createFileRoute } from "@tanstack/react-router";
import { readJson, withApiPermission } from "@/lib/api.server";
import {
  createProduct,
  getManagedProducts,
} from "@/services/products.service.server";
import { createProductSchema } from "@/validators/products";

export const Route = createFileRoute("/api/admin/products/")({
  server: {
    handlers: {
      GET: ({ request }) =>
        withApiPermission(request, { products: ["read"] }, async () =>
          Response.json({ data: await getManagedProducts() }),
        ),
      POST: ({ request }) =>
        withApiPermission(request, { products: ["manage"] }, async () => {
          const input = createProductSchema.parse(await readJson(request));
          return Response.json(
            { data: await createProduct(input) },
            { status: 201 },
          );
        }),
    },
  },
});
