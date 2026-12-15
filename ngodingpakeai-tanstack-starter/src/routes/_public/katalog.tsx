import { createFileRoute, useRouter } from "@tanstack/react-router";
import { DatabaseZap } from "lucide-react";
import KatalogPage from "@/features/sunlit/pages/katalog.page.jsx";
import { siteConfig } from "@/config/site";
import { getCatalogFn } from "@/lib/dewandra";

export const Route = createFileRoute("/_public/katalog")({
  loader: () => getCatalogFn(),
  head: () => ({ meta: [{ title: `Katalog | ${siteConfig.name}` }] }),
  component: KatalogRoute,
  errorComponent: CatalogError,
});

function KatalogRoute() {
  const catalog = Route.useLoaderData();
  return <KatalogPage catalog={catalog} />;
}

function CatalogError() {
  const router = useRouter();
  return (
    <div className="catalog-root">
      <div className="catalog-empty" role="alert">
        <DatabaseZap
          size={24}
          aria-hidden="true"
          style={{ flex: "0 0 auto", color: "var(--color-text-muted)" }}
        />
        <div className="catalog-empty-copy">
          <h1 className="catalog-empty-title">Katalog belum dapat dimuat</h1>
          <p className="catalog-empty-text">
            Data barang sementara tidak tersedia. Pastikan koneksi database aktif,
            lalu coba lagi.
          </p>
          <button
            type="button"
            className="catalog-reset"
            onClick={() => router.invalidate()}
          >
            Coba lagi
          </button>
        </div>
      </div>
    </div>
  );
}
