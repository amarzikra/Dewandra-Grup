import { createFileRoute } from "@tanstack/react-router";
import { readJson, withApiSession } from "@/lib/api.server";
import { applyOrderAction } from "@/services/orders.service.server";
import { scopeFromHeaders } from "@/lib/store-access.server";
import { orderIdSchema, updateOrderSchema } from "@/validators/orders";

export const Route = createFileRoute("/api/orders/$id")({
  server: {
    handlers: {
      PATCH: ({ request, params }) =>
        withApiSession(request, async (session) => {
          const id = orderIdSchema.parse(params.id);
          const input = updateOrderSchema.parse(await readJson(request));
          // The dev preview session is not a stored user. Sales can keep a null
          // cashier while previewing; a real signed-in owner is recorded.
          const actorId = session.user.id;
          const scope = await scopeFromHeaders(request.headers);
          const order = await applyOrderAction(id, actorId, input, scope);
          return Response.json({ data: order });
        }),
    },
  },
});
