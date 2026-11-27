import { createFileRoute } from "@tanstack/react-router";
import { readJson, withApiPermission } from "@/lib/api.server";
import { setUserActive } from "@/services/users.service.server";
import { setUserActiveSchema } from "@/validators/users";

export const Route = createFileRoute("/api/admin/users/$id/status")({
  server: {
    handlers: {
      POST: ({ request, params }) =>
        withApiPermission(request, { users: ["manage"] }, async (session) => {
          const input = setUserActiveSchema.parse(await readJson(request));
          const result = await setUserActive(
            session.user.id,
            params.id,
            input.active,
            request.headers,
          );
          return Response.json({ data: result });
        }),
    },
  },
});
