import { createFileRoute, notFound } from "@tanstack/react-router";
import PenggunaPage from "@/features/sunlit/pages/pengguna.page.jsx";
import { siteConfig } from "@/config/site";
import { getUsersFn } from "@/lib/dewandra";
import { hasPermissionFn } from "@/lib/session";

export const Route = createFileRoute("/_protected/pengguna")({
  beforeLoad: async () => {
    if (!(await hasPermissionFn({ data: { users: ["read"] } })))
      throw notFound();
  },
  loader: () => getUsersFn(),
  head: () => ({ meta: [{ title: `Pengguna & Akses | ${siteConfig.name}` }] }),
  component: PenggunaRoute,
});

function PenggunaRoute() {
  const data = Route.useLoaderData();
  return <PenggunaPage data={data} />;
}
