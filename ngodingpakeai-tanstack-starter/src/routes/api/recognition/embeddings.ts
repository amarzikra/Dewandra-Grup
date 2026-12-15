import { createFileRoute } from "@tanstack/react-router";
import { withApiSession } from "@/lib/api.server";
import { resolveStoreScope } from "@/lib/store-access.server";
import { getRecognitionIndex } from "@/services/recognition.service.server";

export const Route = createFileRoute("/api/recognition/embeddings")({
  server: {
    handlers: {
      GET: ({ request }) =>
        withApiSession(request, async (session) => {
          const scope = await resolveStoreScope(
            session.user.id,
            session.user.role as string | null,
          );
          return Response.json({ data: await getRecognitionIndex(scope) });
        }),
    },
  },
});
