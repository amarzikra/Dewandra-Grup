import { createFileRoute } from "@tanstack/react-router";
import RiwayatPage from "@/features/sunlit/pages/riwayat.page.jsx";
import { siteConfig } from "@/config/site";
import { getRiwayatFn } from "@/lib/dewandra";

export const Route = createFileRoute("/_protected/riwayat")({
  loader: () => getRiwayatFn(),
  head: () => ({ meta: [{ title: `Riwayat Transaksi | ${siteConfig.name}` }] }),
  component: RiwayatRoute,
});

function RiwayatRoute() {
  const data = Route.useLoaderData();
  return <RiwayatPage data={data} />;
}
