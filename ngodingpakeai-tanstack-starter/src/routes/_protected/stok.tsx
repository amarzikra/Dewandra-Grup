import { createFileRoute } from "@tanstack/react-router";
import StokPage from "@/features/sunlit/pages/stok.page.jsx";
import { siteConfig } from "@/config/site";
import { getStockFn } from "@/lib/dewandra";

export const Route = createFileRoute("/_protected/stok")({
  loader: () => getStockFn(),
  head: () => ({ meta: [{ title: `Stok & Pembelian | ${siteConfig.name}` }] }),
  component: StokRoute,
});

function StokRoute() {
  const data = Route.useLoaderData();
  return <StokPage data={data} />;
}
