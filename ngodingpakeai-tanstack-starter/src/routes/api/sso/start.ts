import { createFileRoute } from "@tanstack/react-router";
import { auth } from "@/lib/auth.server";
import { env } from "@/lib/env.server";
import { createSsoToken } from "@/lib/sso.server";

function redirectToSignIn() {
  return Response.redirect(new URL("/sign-in", env.BETTER_AUTH_URL), 302);
}

export const Route = createFileRoute("/api/sso/start")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session) return redirectToSignIn();

        const roles = (session.user.role ?? "")
          .split(",")
          .map((role) => role.trim());
        if (!roles.includes("admin"))
          return new Response("Hanya admin yang dapat membuka aplikasi stok.", {
            status: 403,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          });

        if (!env.SSO_SHARED_SECRET)
          return new Response(
            "SSO belum dikonfigurasi. Tambahkan SSO_SHARED_SECRET di .env.local.",
            {
              status: 503,
              headers: { "Content-Type": "text/plain; charset=utf-8" },
            },
          );

        const token = createSsoToken({
          id: session.user.id,
          email: session.user.email,
          name: session.user.name,
          role: session.user.role,
        });
        const target = new URL("/api/auth/sso/handoff", env.STOK_APP_URL);
        target.searchParams.set("token", token);

        return new Response(null, {
          status: 302,
          headers: {
            Location: target.toString(),
            "Cache-Control": "no-store",
          },
        });
      },
    },
  },
});
