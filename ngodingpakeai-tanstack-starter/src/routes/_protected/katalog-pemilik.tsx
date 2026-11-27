import { createFileRoute, notFound } from "@tanstack/react-router";
import ProdukPage from "@/features/sunlit/pages/produk.page.jsx";
import { siteConfig } from "@/config/site";
import { getManagedProductsFn } from "@/lib/products";
import { hasPermissionFn } from "@/lib/session";

export const Route = createFileRoute("/_protected/katalog-pemilik")({
  beforeLoad: async () => {
    if (!(await hasPermissionFn({ data: { products: ["read"] } })))
      throw notFound();
  },
  loader: () => getManagedProductsFn(),
  head: () => ({ meta: [{ title: `Kelola Produk | ${siteConfig.name}` }] }),
  component: ProdukRoute,
});

function ProdukRoute() {
  const data = Route.useLoaderData();
  return <ProdukPage data={data} />;
}
