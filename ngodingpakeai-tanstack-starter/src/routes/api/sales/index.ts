import { createFileRoute } from "@tanstack/react-router";
import { readJson, withApiSession } from "@/lib/api.server";
import { createSale } from "@/services/sales.service.server";
import { scopeFromHeaders } from "@/lib/store-access.server";
import { createSaleSchema } from "@/validators/sales";

export const Route = createFileRoute("/api/sales/")({
  server: {
    handlers: {
      POST: ({ request }) =>
        withApiSession(request, async (session) => {
          const input = createSaleSchema.parse(await readJson(request));
          const actorId = session.user.id;
          const scope = await scopeFromHeaders(request.headers);
          const sale = await createSale(
            actorId,
            session.user.name || "Kasir",
            input,
            scope,
          );
          return Response.json({ data: sale }, { status: 201 });
        }),
    },
  },
});
