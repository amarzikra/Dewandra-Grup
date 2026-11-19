import { createFileRoute } from "@tanstack/react-router";
import { readJson, withApiPermission } from "@/lib/api.server";
import {
  applyInventoryMutation,
  getInventoryOverview,
} from "@/services/inventory.service.server";
import { inventoryMutationSchema } from "@/validators/inventory";

export const Route = createFileRoute("/api/admin/inventory/")({
  server: {
    handlers: {
      GET: ({ request }) =>
        withApiPermission(request, { inventory: ["read"] }, async () =>
          Response.json({ data: await getInventoryOverview() }),
        ),
      POST: ({ request }) =>
        withApiPermission(request, { inventory: ["manage"] }, async () => {
          const input = inventoryMutationSchema.parse(await readJson(request));
          return Response.json({
            data: await applyInventoryMutation(input),
          });
        }),
    },
  },
});
