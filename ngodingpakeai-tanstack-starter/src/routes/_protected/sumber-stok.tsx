import { createFileRoute, notFound } from "@tanstack/react-router";
import SumberStokPage from "@/features/sunlit/pages/sumber-stok.page.jsx";
import { siteConfig } from "@/config/site";
import { getInventoryOverviewFn } from "@/lib/inventory";
import { hasPermissionFn } from "@/lib/session";

export const Route = createFileRoute("/_protected/sumber-stok")({
  beforeLoad: async () => {
    if (!(await hasPermissionFn({ data: { inventory: ["read"] } })))
      throw notFound();
  },
  loader: () => getInventoryOverviewFn(),
  head: () => ({ meta: [{ title: `Sumber Stok | ${siteConfig.name}` }] }),
  component: SumberStokRoute,
});

function SumberStokRoute() {
  const data = Route.useLoaderData();
  return <SumberStokPage data={data} />;
}
