import { createFileRoute } from "@tanstack/react-router";
import { readProductImage } from "@/services/media.service.server";

export const Route = createFileRoute("/products/$file")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const image = await readProductImage(params.file);
        if (!image) return new Response("Not found", { status: 404 });
        return new Response(new Uint8Array(image.data), {
          headers: {
            "Content-Type": image.contentType,
            "Cache-Control": "public, max-age=31536000, immutable",
          },
        });
      },
    },
  },
});
