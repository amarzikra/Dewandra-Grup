import { createFileRoute, notFound } from "@tanstack/react-router";
import KalibrasiPage from "@/features/sunlit/pages/kalibrasi.page.jsx";
import { getCalibrationDataFn } from "@/lib/products";
import { hasPermissionFn } from "@/lib/session";
import { siteConfig } from "@/config/site";

export const Route = createFileRoute("/_protected/kalibrasi")({
  beforeLoad: async () => {
    if (!(await hasPermissionFn({ data: { products: ["manage"] } })))
      throw notFound();
  },
  loader: () => getCalibrationDataFn(),
  head: () => ({ meta: [{ title: `Kalibrasi Kamera | ${siteConfig.name}` }] }),
  component: KalibrasiRoute,
});

function KalibrasiRoute() {
  const data = Route.useLoaderData();
  return <KalibrasiPage data={data} />;
}
