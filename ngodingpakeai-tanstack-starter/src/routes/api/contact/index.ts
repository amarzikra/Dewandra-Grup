import { createFileRoute } from "@tanstack/react-router";
import { readJson, withPublicApi } from "@/lib/api.server";
import { createContactMessage } from "@/services/dewandra.service.server";
import { createContactSchema } from "@/validators/dewandra";

export const Route = createFileRoute("/api/contact/")({
  server: {
    handlers: {
      POST: ({ request }) =>
        withPublicApi(request, async () => {
          const input = createContactSchema.parse(await readJson(request));
          const message = await createContactMessage(input);
          return Response.json({ data: message }, { status: 201 });
        }),
    },
  },
});
