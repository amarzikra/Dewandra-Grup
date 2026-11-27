import { createFileRoute } from "@tanstack/react-router";
import { ApiError, withApiPermission } from "@/lib/api.server";
import { saveProductImage } from "@/services/products.service.server";

export const Route = createFileRoute("/api/admin/products/image")({
  server: {
    handlers: {
      POST: ({ request }) =>
        withApiPermission(request, { products: ["manage"] }, async () => {
          const form = await request.formData().catch(() => null);
          const file = form?.get("file");
          if (!(file instanceof File))
            throw new ApiError(400, "FILE_REQUIRED", "Pilih file gambar.");
          return Response.json(
            { data: await saveProductImage(file) },
            { status: 201 },
          );
        }),
    },
  },
});
