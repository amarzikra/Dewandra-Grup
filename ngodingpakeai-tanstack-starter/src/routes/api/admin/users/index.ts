import { createFileRoute } from "@tanstack/react-router";
import { readJson, withApiPermission } from "@/lib/api.server";
import {
  createManagedUser,
  getUsersData,
} from "@/services/users.service.server";
import { createUserSchema } from "@/validators/users";

export const Route = createFileRoute("/api/admin/users/")({
  server: {
    handlers: {
      GET: ({ request }) =>
        withApiPermission(request, { users: ["read"] }, async () =>
          Response.json(await getUsersData()),
        ),
      POST: ({ request }) =>
        withApiPermission(request, { users: ["manage"] }, async (session) => {
          const input = createUserSchema.parse(await readJson(request));
          const created = await createManagedUser(session.user.id, input);
          return Response.json({ data: created }, { status: 201 });
        }),
    },
  },
});
