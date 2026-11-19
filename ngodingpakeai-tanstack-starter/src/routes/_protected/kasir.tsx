import { createFileRoute } from "@tanstack/react-router";
import KasirPage from "@/features/sunlit/pages/kasir.page.jsx";
import { siteConfig } from "@/config/site";
import { getCatalogFn } from "@/lib/dewandra";

export const Route = createFileRoute("/_protected/kasir")({
  loader: () => getCatalogFn(),
  head: () => ({ meta: [{ title: `Kasir | ${siteConfig.name}` }] }),
  component: KasirRoute,
});

function KasirRoute() {
  const catalog = Route.useLoaderData();
  return <KasirPage catalog={catalog} />;
}
