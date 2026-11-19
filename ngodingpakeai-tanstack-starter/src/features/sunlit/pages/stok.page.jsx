import { useState } from "react";
import { storeLogos } from "@/config/dewandra";
import { formatPrice } from "@/features/sunlit/format";

const VIEW_OPTIONS = [
  { value: "stok", label: "Stok" },
  { value: "pembelian", label: "Pembelian" },
  { value: "pemasok", label: "Pemasok" },
];

function formatQty(value) {
  return value.toLocaleString("id-ID", { maximumFractionDigits: 2 });
}

function formatDate(value) {
  return new Date(value).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function stockStatus(product) {
  if (!product.inventoryLinked) {
    return {
      label: "Belum tertaut",
      tone: "muted",
      icon: "lucide:link-2-off",
    };
  }
  if (product.stock === 0) {
    return { label: "Habis", tone: "danger", icon: "lucide:x-circle" };
  }
  if (product.stock <= product.minStock) {
    return { label: "Menipis", tone: "warning", icon: "lucide:triangle-alert" };
  }
  return { label: "Aman", tone: "positive", icon: "lucide:circle-check" };
}

function sourceLabel(source) {
  if (source === "live") return "Stok live";
  if (source === "cache") return "Cache stok";
  return "Belum tertaut";
}

export default function Page({ data }) {
  const [view, setView] = useState("stok");
  const [storeFilter, setStoreFilter] = useState("all");
  const [search, setSearch] = useState("");

  const products = data.products;
  const purchases = data.purchases;
  const suppliers = data.suppliers;
  const stores = data.stores;

  const storeProducts = products.filter(
    (product) => storeFilter === "all" || product.storeId === storeFilter,
  );
  const normalizedSearch = search.trim().toLowerCase();
  const filteredStock = storeProducts.filter((product) => {
    if (!normalizedSearch) return true;
    return [product.name, product.sku]
      .join(" ")
      .toLowerCase()
      .includes(normalizedSearch);
  });
  const storePurchases = purchases.filter(
    (purchase) => storeFilter === "all" || purchase.storeId === storeFilter,
  );
  const storeSuppliers = suppliers.filter(
    (supplier) => storeFilter === "all" || supplier.storeId === storeFilter,
  );

  const linkedProducts = products.filter((product) => product.inventoryLinked);
  const inventoryValue = linkedProducts.reduce(
    (sum, product) => sum + product.stock * product.buyPrice,
    0,
  );
  const lowStockCount = linkedProducts.filter(
    (product) => product.stock <= product.minStock,
  ).length;
  const unlinkedCount = products.length - linkedProducts.length;
  const now = new Date();
  const monthlyPurchaseTotal = purchases
    .filter((purchase) => {
      const date = new Date(purchase.date);
      return (
        date.getMonth() === now.getMonth() &&
        date.getFullYear() === now.getFullYear()
      );
    })
    .reduce((sum, purchase) => sum + purchase.totalAmount, 0);
  const activeSupplierCount = suppliers.filter(
    (supplier) => supplier.isActive,
  ).length;

  function resetSearch() {
    setSearch("");
  }

  return (
    <div className="stok-root">
      <header className="stok-header">
        <div className="stok-header-copy">
          <p className="stok-kicker">Operasional</p>
          <h1 className="stok-title">Stok & pembelian.</h1>
          <p className="stok-lede">
            Pantau stok dari aplikasi stok. Perubahan stok hanya dilakukan di
            aplikasi stok.
          </p>
        </div>
        <div className="stok-header-actions">
          <span className="stok-chip">
            <iconify-icon
              icon={
                data.stockSource === "live" ? "lucide:radio" : "lucide:database"
              }
              aria-hidden="true"
              style={{ fontSize: "14px" }}
            ></iconify-icon>
            {sourceLabel(data.stockSource)}
          </span>
          <a
            className="stok-primary"
            href="/api/sso/start"
            target="_blank"
            rel="noreferrer"
          >
            <iconify-icon
              icon="lucide:package"
              aria-hidden="true"
              style={{ fontSize: "18px" }}
            ></iconify-icon>
            Buka aplikasi stok
          </a>
        </div>
      </header>

      {data.stockSource !== "live" ? (
        <div className="integration-banner">
          <iconify-icon
            icon="lucide:info"
            aria-hidden="true"
            style={{ flex: "0 0 auto", fontSize: "16px" }}
          ></iconify-icon>
          {data.stockMessage ??
            "Stok sementara memakai data cache. Buka aplikasi stok untuk menyegarkan data."}
        </div>
      ) : null}

      <section className="stok-summary" aria-label="Ringkasan stok">
        <div className="stok-summary-grid">
          <div>
            <p className="stok-metric-label">Nilai stok tertaut</p>
            <p className="stok-metric-value">{formatPrice(inventoryValue)}</p>
            <p className="stok-metric-sub">
              {linkedProducts.length} produk tertaut
            </p>
          </div>
          <div>
            <p className="stok-metric-label">Barang menipis</p>
            <p className="stok-metric-value">{lowStockCount}</p>
            <p className="stok-metric-sub">Pada atau di bawah minimum</p>
          </div>
          <div>
            <p className="stok-metric-label">Belum tertaut</p>
            <p className="stok-metric-value">{unlinkedCount}</p>
            <p className="stok-metric-sub">
              {unlinkedCount > 0
                ? "Tautkan di halaman Sumber stok"
                : "Semua produk sudah tertaut"}
            </p>
          </div>
          <div>
            <p className="stok-metric-label">Pembelian bulan ini</p>
            <p className="stok-metric-value">
              {formatPrice(monthlyPurchaseTotal)}
            </p>
            <p className="stok-metric-sub">
              {activeSupplierCount} pemasok aktif
            </p>
          </div>
        </div>
      </section>

      <section className="stok-toolbar" aria-label="Filter stok">
        <div
          className="stok-segment"
          role="group"
          aria-label="Tampilan stok dan pembelian"
        >
          {VIEW_OPTIONS.map((option) => (
            <button
              type="button"
              className="stok-segment-button"
              key={option.value}
              aria-pressed={view === option.value}
              onClick={() => setView(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div className="stok-field stok-field-store">
          <label className="stok-label" htmlFor="stok-store">
            Toko
          </label>
          <select
            id="stok-store"
            className="stok-select"
            value={storeFilter}
            onChange={(event) => setStoreFilter(event.target.value)}
          >
            <option value="all">Semua toko</option>
            {stores.map((store) => (
              <option value={store.id} key={store.id}>
                {store.name}
              </option>
            ))}
          </select>
        </div>

        {view === "stok" ? (
          <div className="stok-field stok-field-search">
            <label className="stok-label" htmlFor="stok-search">
              Cari barang
            </label>
            <div className="stok-search-wrap">
              <iconify-icon
                className="stok-search-icon"
                icon="lucide:search"
                aria-hidden="true"
                style={{ fontSize: "18px" }}
              ></iconify-icon>
              <input
                id="stok-search"
                className="stok-input stok-input-search"
                type="search"
                value={search}
                placeholder="Nama barang atau SKU"
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
          </div>
        ) : null}
      </section>

      {view === "stok" ? (
        <section className="stok-card">
          <div className="stok-panel-head">
            <div>
              <h2 className="stok-panel-title">Persediaan barang</h2>
              <p className="stok-panel-sub">
                Stok, batas minimum, harga beli, dan status penautan.
              </p>
            </div>
            <span className="stok-count">{filteredStock.length} barang</span>
          </div>

          {filteredStock.length > 0 ? (
            <>
              <div className="stok-table-scroll">
                <table className="stok-table">
                  <caption className="stok-sr-only">
                    Daftar persediaan barang per toko
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Barang</th>
                      <th scope="col">Toko</th>
                      <th scope="col" style={{ textAlign: "right" }}>
                        Stok
                      </th>
                      <th scope="col" style={{ textAlign: "right" }}>
                        Minimum
                      </th>
                      <th scope="col">Status</th>
                      <th scope="col" style={{ textAlign: "right" }}>
                        Harga beli
                      </th>
                      <th scope="col">Sumber</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredStock.map((product) => {
                      const status = stockStatus(product);
                      return (
                        <tr key={product.id}>
                          <td>
                            <span className="stok-product-name">
                              {product.name}
                            </span>
                            <span className="stok-product-meta">
                              {" "}
                              {product.sku} / {product.unit}
                            </span>
                          </td>
                          <td>
                            <span className="store-cell">
                              <img
                                className="store-cell-logo"
                                src={storeLogos[product.storeSlug]}
                                alt=""
                                loading="lazy"
                                decoding="async"
                              />
                              {product.store}
                            </span>
                          </td>
                          <td className="stok-number">
                            {formatQty(product.stock)} {product.unit}
                            {product.inventoryLinked &&
                            product.conversionFactor !== 1 ? (
                              <span className="integration-hint">
                                1 {product.inventoryUnit} ={" "}
                                {formatQty(product.conversionFactor)}{" "}
                                {product.unit}
                              </span>
                            ) : null}
                          </td>
                          <td className="stok-number">
                            {formatQty(product.minStock)}
                          </td>
                          <td>
                            <span className="stok-status">
                              <iconify-icon
                                className="stok-status-icon"
                                data-tone={status.tone}
                                icon={status.icon}
                                aria-hidden="true"
                                style={{ fontSize: "14px" }}
                              ></iconify-icon>
                              {status.label}
                            </span>
                          </td>
                          <td className="stok-number">
                            {formatPrice(product.buyPrice)}
                          </td>
                          <td>
                            <span className="integration-muted">
                              {product.inventoryLinked
                                ? product.inventorySource === "live"
                                  ? "Live"
                                  : "Cache"
                                : "Belum tertaut"}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="stok-table-hint">
                Geser tabel untuk melihat semua kolom.
              </p>
            </>
          ) : (
            <div className="stok-empty" role="status">
              <iconify-icon
                icon="lucide:search-x"
                aria-hidden="true"
                style={{ flex: "0 0 auto", fontSize: "24px" }}
              ></iconify-icon>
              <div className="stok-empty-copy">
                <h3 className="stok-empty-title">Barang tidak ditemukan</h3>
                <p className="stok-empty-text">
                  Coba kata kunci lain atau reset pencarian.
                </p>
                <button
                  type="button"
                  className="stok-reset"
                  onClick={resetSearch}
                >
                  Reset pencarian
                </button>
              </div>
            </div>
          )}
        </section>
      ) : view === "pembelian" ? (
        <section className="stok-card">
          <div className="stok-panel-head">
            <div>
              <h2 className="stok-panel-title">Pembelian terbaru</h2>
              <p className="stok-panel-sub">
                Riwayat barang masuk dari pemasok. Catat pembelian baru di
                aplikasi stok.
              </p>
            </div>
            <span className="stok-count">
              {storePurchases.length} pembelian
            </span>
          </div>

          {storePurchases.length > 0 ? (
            <>
              <div className="stok-table-scroll">
                <table className="stok-table">
                  <caption className="stok-sr-only">
                    Daftar pembelian terbaru
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Invoice</th>
                      <th scope="col">Tanggal</th>
                      <th scope="col">Toko</th>
                      <th scope="col">Pemasok</th>
                      <th scope="col">Metode</th>
                      <th scope="col" style={{ textAlign: "right" }}>
                        Total
                      </th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {storePurchases.map((purchase) => (
                      <tr key={purchase.id}>
                        <td>
                          <span className="stok-product-name">
                            {purchase.invoiceNumber}
                          </span>
                          {purchase.notes ? (
                            <span className="stok-product-meta">
                              {" "}
                              {purchase.notes}
                            </span>
                          ) : null}
                        </td>
                        <td>{formatDate(purchase.date)}</td>
                        <td>
                          <span className="store-cell">
                            <img
                              className="store-cell-logo"
                              src={storeLogos[purchase.storeSlug]}
                              alt=""
                              loading="lazy"
                              decoding="async"
                            />
                            {purchase.store}
                          </span>
                        </td>
                        <td>{purchase.supplier}</td>
                        <td>
                          {purchase.paymentMethod === "cash"
                            ? "Tunai"
                            : "Transfer"}
                        </td>
                        <td className="stok-number">
                          {formatPrice(purchase.totalAmount)}
                        </td>
                        <td>
                          <span className="stok-status">
                            <iconify-icon
                              className="stok-status-icon"
                              data-tone="positive"
                              icon="lucide:circle-check"
                              aria-hidden="true"
                              style={{ fontSize: "14px" }}
                            ></iconify-icon>
                            Diterima
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="stok-table-hint">
                Geser tabel untuk melihat semua kolom.
              </p>
            </>
          ) : (
            <div className="stok-empty" role="status">
              <iconify-icon
                icon="lucide:package"
                aria-hidden="true"
                style={{ flex: "0 0 auto", fontSize: "24px" }}
              ></iconify-icon>
              <div className="stok-empty-copy">
                <h3 className="stok-empty-title">Belum ada pembelian</h3>
                <p className="stok-empty-text">
                  Pembelian yang dicatat di aplikasi stok akan tampil di sini.
                </p>
              </div>
            </div>
          )}
        </section>
      ) : (
        <section className="stok-card">
          <div className="stok-panel-head">
            <div>
              <h2 className="stok-panel-title">Pemasok</h2>
              <p className="stok-panel-sub">
                Daftar pemasok yang terhubung dengan toko.
              </p>
            </div>
            <span className="stok-count">{storeSuppliers.length} pemasok</span>
          </div>

          {storeSuppliers.length > 0 ? (
            <>
              <div className="stok-table-scroll">
                <table className="stok-table">
                  <caption className="stok-sr-only">Daftar pemasok</caption>
                  <thead>
                    <tr>
                      <th scope="col">Nama</th>
                      <th scope="col">Toko</th>
                      <th scope="col">Telepon</th>
                      <th scope="col">Alamat</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {storeSuppliers.map((supplier) => (
                      <tr key={supplier.id}>
                        <td>
                          <span className="stok-product-name">
                            {supplier.name}
                          </span>
                        </td>
                        <td>
                          <span className="store-cell">
                            <img
                              className="store-cell-logo"
                              src={storeLogos[supplier.storeSlug]}
                              alt=""
                              loading="lazy"
                              decoding="async"
                            />
                            {supplier.store}
                          </span>
                        </td>
                        <td>{supplier.phone || "-"}</td>
                        <td>{supplier.address || "-"}</td>
                        <td>
                          <span className="stok-status">
                            <iconify-icon
                              className="stok-status-icon"
                              data-tone={
                                supplier.isActive ? "positive" : "danger"
                              }
                              icon={
                                supplier.isActive
                                  ? "lucide:circle-check"
                                  : "lucide:x-circle"
                              }
                              aria-hidden="true"
                              style={{ fontSize: "14px" }}
                            ></iconify-icon>
                            {supplier.isActive ? "Aktif" : "Nonaktif"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="stok-table-hint">
                Geser tabel untuk melihat semua kolom.
              </p>
            </>
          ) : (
            <div className="stok-empty" role="status">
              <iconify-icon
                icon="lucide:truck"
                aria-hidden="true"
                style={{ flex: "0 0 auto", fontSize: "24px" }}
              ></iconify-icon>
              <div className="stok-empty-copy">
                <h3 className="stok-empty-title">Belum ada pemasok</h3>
                <p className="stok-empty-text">
                  Pilih toko lain untuk melihat daftar pemasok.
                </p>
              </div>
            </div>
          )}
        </section>
      )}

      <p className="stok-sample-note">
        <iconify-icon
          icon="lucide:info"
          aria-hidden="true"
          style={{ flex: "0 0 auto", fontSize: "14px" }}
        ></iconify-icon>
        Halaman ini hanya membaca stok dari aplikasi stok. Penyesuaian stok dan
        pembelian dilakukan di aplikasi stok agar stok tetap akurat.
      </p>
    </div>
  );
}
