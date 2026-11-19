import { createFileRoute } from "@tanstack/react-router";
import DashboardPage from "@/features/sunlit/pages/dashboard.page.jsx";
import { siteConfig } from "@/config/site";
import { getDashboardFn } from "@/lib/dewandra";

export const Route = createFileRoute("/_protected/dashboard")({
  loader: () => getDashboardFn(),
  head: () => ({ meta: [{ title: `Dashboard Pemilik | ${siteConfig.name}` }] }),
  component: DashboardRoute,
});

function DashboardRoute() {
  const data = Route.useLoaderData();
  return <DashboardPage data={data} />;
}
