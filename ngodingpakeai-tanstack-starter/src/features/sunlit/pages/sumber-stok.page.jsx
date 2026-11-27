import { useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { storeLogos } from "@/config/dewandra";
import { formatDateTime } from "@/features/sunlit/format";

function statusTone(link, available) {
  if (!link)
    return { label: "Belum tertaut", tone: "muted", icon: "lucide:link-2-off" };
  if (available <= 0)
    return { label: "Habis", tone: "danger", icon: "lucide:x-circle" };
  if (available <= link.availableMinStock * link.conversionFactor)
    return { label: "Menipis", tone: "warning", icon: "lucide:triangle-alert" };
  return {
    label: link.live ? "Tersinkron" : "Cache",
    tone: "positive",
    icon: link.live ? "lucide:circle-check" : "lucide:database",
  };
}

function StoreRow({ store, inventoryStores, busy, onLink, onUnlink }) {
  const suggested = inventoryStores.find(
    (candidate) => candidate.code === store.suggestedCode,
  );
  const [selected, setSelected] = useState(
    store.link?.inventoryStoreId ?? suggested?.id ?? "",
  );

  return (
    <tr>
      <td>
        <span className="store-cell">
          <img
            className="store-cell-logo"
            src={storeLogos[store.storeSlug]}
            alt=""
            loading="lazy"
            decoding="async"
          />
          <span>
            <span className="stok-product-name">{store.storeName}</span>
            <span className="stok-product-meta"> {store.storeCategory}</span>
          </span>
        </span>
      </td>
      <td>
        {store.link ? (
          <span className="stok-product-name">
            {store.link.inventoryStoreCode}
          </span>
        ) : store.suggestedCode ? (
          <span className="integration-muted">
            Saran: {store.suggestedCode}
          </span>
        ) : (
          <span className="integration-muted">-</span>
        )}
      </td>
      <td>
        <select
          className="stok-select"
          value={selected}
          aria-label={`Toko stok untuk ${store.storeName}`}
          disabled={busy || inventoryStores.length === 0}
          onChange={(event) => setSelected(event.target.value)}
        >
          <option value="">Pilih toko stok</option>
          {inventoryStores.map((candidate) => (
            <option key={candidate.id} value={candidate.id}>
              {candidate.code} - {candidate.name}
            </option>
          ))}
        </select>
      </td>
      <td>
        <span className="stok-status">
          <iconify-icon
            className="stok-status-icon"
            data-tone={store.link ? "positive" : "muted"}
            icon={store.link ? "lucide:link-2" : "lucide:link-2-off"}
            aria-hidden="true"
            style={{ fontSize: "14px" }}
          ></iconify-icon>
          {store.link ? "Tertaut" : "Belum tertaut"}
        </span>
      </td>
      <td>
        <div className="integration-actions">
          <button
            type="button"
            className="stok-adjust"
            disabled={busy || !selected || inventoryStores.length === 0}
            onClick={() => onLink(store.storeId, selected)}
          >
            {store.link ? "Perbarui" : "Tautkan"}
          </button>
          {store.link ? (
            <button
              type="button"
              className="integration-remove"
              disabled={busy}
              onClick={() => onUnlink(store.storeId)}
            >
              Lepas
            </button>
          ) : null}
        </div>
      </td>
    </tr>
  );
}

function ProductRow({
  product,
  store,
  storeLink,
  inventoryProducts,
  canLink,
  busy,
  onLink,
  onUnlink,
}) {
  const candidates = storeLink
    ? inventoryProducts.filter(
        (candidate) => candidate.storeId === storeLink.inventoryStoreId,
      )
    : [];
  const fallback = product.link
    ? {
        id: product.link.inventoryProductId,
        sku: product.link.inventorySku,
        name: product.link.inventoryName,
        unit: product.link.inventoryUnit,
        currentStock: product.link.availableStock,
      }
    : null;
  const options =
    candidates.length > 0 ? candidates : fallback ? [fallback] : [];
  const initialInventoryId =
    product.link?.inventoryProductId ??
    product.suggestedInventoryProductId ??
    "";
  const [selected, setSelected] = useState(initialInventoryId);
  const [factor, setFactor] = useState(
    product.link?.conversionFactor?.toString() ??
      product.suggestedConversionFactor?.toString() ??
      "",
  );
  const selectedProduct = options.find(
    (candidate) => candidate.id === selected,
  );
  const factorNumber = Number(factor);
  const activeFactor = product.link?.conversionFactor ?? factorNumber;
  const available =
    product.link && activeFactor > 0
      ? product.link.availableStock * activeFactor
      : selectedProduct && factorNumber > 0
        ? selectedProduct.currentStock * factorNumber
        : null;
  const tone = statusTone(
    product.link ? { ...product.link, conversionFactor: activeFactor } : null,
    available ?? 0,
  );

  return (
    <tr>
      <td>
        <span className="stok-product-name">{product.productName}</span>
        <span className="stok-product-meta">
          {" "}
          {product.productSku} / {product.productUnit}
        </span>
      </td>
      <td>
        <span className="store-cell">
          <img
            className="store-cell-logo"
            src={storeLogos[store?.storeSlug]}
            alt=""
            loading="lazy"
            decoding="async"
          />
          {store?.storeName ?? "-"}
        </span>
      </td>
      <td>
        <select
          className="stok-select integration-product-select"
          value={selected}
          aria-label={`Barang stok untuk ${product.productName}`}
          disabled={busy || !storeLink || options.length === 0}
          onChange={(event) => setSelected(event.target.value)}
        >
          <option value="">
            {storeLink ? "Pilih barang stok" : "Tautkan toko dulu"}
          </option>
          {options.map((candidate) => (
            <option key={candidate.id} value={candidate.id}>
              {candidate.sku} - {candidate.name} ({candidate.unit})
            </option>
          ))}
        </select>
        {product.suggestionReason && !product.link ? (
          <span className="integration-hint">
            Saran: {product.suggestionReason}
          </span>
        ) : null}
      </td>
      <td>
        <input
          className="stok-input integration-factor"
          type="number"
          inputMode="decimal"
          min="0.0001"
          step="0.0001"
          value={factor}
          aria-label={`Faktor konversi ${product.productName}`}
          disabled={busy || !selected}
          placeholder="1"
          onChange={(event) => setFactor(event.target.value)}
        />
      </td>
      <td className="stok-number">
        {available === null ? (
          "-"
        ) : (
          <>
            {available.toLocaleString("id-ID", {
              maximumFractionDigits: 2,
            })}{" "}
            {product.productUnit}
          </>
        )}
      </td>
      <td>
        <span className="stok-status">
          <iconify-icon
            className="stok-status-icon"
            data-tone={tone.tone}
            icon={tone.icon}
            aria-hidden="true"
            style={{ fontSize: "14px" }}
          ></iconify-icon>
          {tone.label}
        </span>
      </td>
      <td>
        <div className="integration-actions">
          <button
            type="button"
            className="stok-adjust"
            disabled={
              busy ||
              !selected ||
              !factorNumber ||
              factorNumber <= 0 ||
              !canLink ||
              options.length === 0
            }
            onClick={() => onLink(product.productId, selected, factorNumber)}
          >
            {product.link ? "Perbarui" : "Tautkan"}
          </button>
          {product.link ? (
            <button
              type="button"
              className="integration-remove"
              disabled={busy}
              onClick={() => onUnlink(product.productId)}
            >
              Lepas
            </button>
          ) : null}
        </div>
      </td>
    </tr>
  );
}

export default function Page({ data }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [storeFilter, setStoreFilter] = useState("all");
  const [linkFilter, setLinkFilter] = useState("all");

  const storeById = new Map(data.stores.map((store) => [store.storeId, store]));
  const normalizedSearch = search.trim().toLowerCase();
  const filteredProducts = data.products.filter((product) => {
    const matchesStore =
      storeFilter === "all" || product.productStoreId === storeFilter;
    const matchesLink =
      linkFilter === "all" ||
      (linkFilter === "linked" ? Boolean(product.link) : !product.link);
    if (!matchesStore || !matchesLink) return false;
    if (!normalizedSearch) return true;
    return [
      product.productName,
      product.productSku,
      product.link?.inventorySku ?? "",
      product.link?.inventoryName ?? "",
    ]
      .join(" ")
      .toLowerCase()
      .includes(normalizedSearch);
  });

  async function mutate(input, successMessage) {
    if (pending) return;
    setPending(true);
    setNotice("");
    setError("");
    try {
      const response = await fetch("/api/admin/inventory", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(
          payload?.error?.message ?? "Perubahan tidak dapat disimpan.",
        );
      setNotice(successMessage);
      await router.invalidate();
      return payload?.data ?? null;
    } catch (mutationError) {
      setError(
        mutationError instanceof Error
          ? mutationError.message
          : "Perubahan tidak dapat disimpan.",
      );
      return null;
    } finally {
      setPending(false);
    }
  }

  const canLink = data.api.ok && data.inventoryStores.length > 0;
  const suggestions = data.products.filter(
    (product) => !product.link && product.suggestedInventoryProductId,
  );

  async function linkSuggested() {
    const result = await mutate(
      { action: "link-suggested-products" },
      "Memproses saran tautan...",
    );
    if (!result || typeof result.linked !== "number") return;
    setNotice(
      `${result.linked} barang berhasil ditautkan otomatis.` +
        (result.failed.length > 0
          ? ` ${result.failed.length} saran gagal dan perlu diperiksa manual.`
          : ""),
    );
  }

  return (
    <div className="stok-root">
      <header className="stok-header">
        <div className="stok-header-copy">
          <p className="stok-kicker">Integrasi</p>
          <h1 className="stok-title">Sumber stok.</h1>
          <p className="stok-lede">
            Hubungkan toko dan barang Dewandra ke aplikasi stok. Stok, mutasi,
            dan pembelian tetap dikelola di aplikasi stok.
          </p>
        </div>
        <div className="stok-header-actions">
          <span className="stok-chip">
            <iconify-icon
              icon={data.api.ok ? "lucide:link-2" : "lucide:wifi-off"}
              aria-hidden="true"
              style={{ fontSize: "14px" }}
            ></iconify-icon>
            {data.api.ok ? "Terhubung" : "Tidak terhubung"}
          </span>
          <button
            type="button"
            className="stok-primary"
            disabled={pending || !data.api.ok}
            onClick={() =>
              mutate({ action: "sync" }, "Stok terbaru berhasil disinkronkan.")
            }
          >
            <iconify-icon
              icon="lucide:refresh-cw"
              aria-hidden="true"
              style={{ fontSize: "18px" }}
            ></iconify-icon>
            Sinkronkan stok
          </button>
        </div>
      </header>

      {!data.api.ok ? (
        <div className="integration-banner" role="alert">
          <iconify-icon
            icon="lucide:wifi-off"
            aria-hidden="true"
            style={{ fontSize: "18px" }}
          ></iconify-icon>
          <span>
            {data.api.message ??
              "Aplikasi stok tidak dapat dihubungi. Tautan yang sudah ada tetap bisa dilepas."}
          </span>
        </div>
      ) : null}

      {notice ? (
        <p className="integration-banner" role="status">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className="integration-banner integration-banner-error" role="alert">
          {error}
        </p>
      ) : null}

      <section className="stok-summary" aria-label="Ringkasan integrasi stok">
        <div className="stok-summary-grid">
          <div>
            <p className="stok-metric-label">Toko tertaut</p>
            <p className="stok-metric-value">
              {data.summary.linkedStores}/{data.summary.totalStores}
            </p>
            <p className="stok-metric-sub">Satu toko stok untuk satu toko</p>
          </div>
          <div>
            <p className="stok-metric-label">Barang tertaut</p>
            <p className="stok-metric-value">
              {data.summary.linkedProducts}/{data.summary.totalProducts}
            </p>
            <p className="stok-metric-sub">Barang stok sebagai sumber stok</p>
          </div>
          <div>
            <p className="stok-metric-label">Stok menipis</p>
            <p className="stok-metric-value">{data.summary.lowStockProducts}</p>
            <p className="stok-metric-sub">Barang tertaut di bawah minimum</p>
          </div>
          <div>
            <p className="stok-metric-label">Sinkron terakhir</p>
            <p className="stok-metric-value integration-date">
              {formatDateTime(data.summary.lastSyncedAt)}
            </p>
            <p className="stok-metric-sub">
              {data.summary.unlinkedProducts} barang belum tertaut
            </p>
          </div>
        </div>
      </section>

      <section className="stok-card">
        <div className="stok-panel-head">
          <div>
            <h2 className="stok-panel-title">Tautan toko</h2>
            <p className="stok-panel-sub">
              Cocokkan lima toko Dewandra dengan toko di aplikasi stok.
            </p>
          </div>
          <span className="stok-count">{data.stores.length} toko</span>
        </div>
        <div className="stok-table-scroll">
          <table className="stok-table">
            <caption className="stok-sr-only">
              Tautan toko Dewandra dengan toko aplikasi stok
            </caption>
            <thead>
              <tr>
                <th scope="col">Toko Dewandra</th>
                <th scope="col">Kode</th>
                <th scope="col">Toko stok</th>
                <th scope="col">Status</th>
                <th scope="col">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {data.stores.map((store) => (
                <StoreRow
                  key={`${store.storeId}-${store.link?.inventoryStoreId ?? "none"}`}
                  store={store}
                  inventoryStores={data.inventoryStores}
                  busy={pending}
                  onLink={(storeId, inventoryStoreId) =>
                    mutate(
                      { action: "link-store", storeId, inventoryStoreId },
                      `Toko ${store.storeName} berhasil ditautkan.`,
                    )
                  }
                  onUnlink={(storeId) =>
                    mutate(
                      { action: "unlink-store", storeId },
                      `Tautan toko ${store.storeName} dilepas.`,
                    )
                  }
                />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="stok-card">
        <div className="stok-panel-head">
          <div>
            <h2 className="stok-panel-title">Tautan barang</h2>
            <p className="stok-panel-sub">
              Pilih barang stok yang sama. Isi faktor konversi jika satuannya
              berbeda.
            </p>
          </div>
          <div className="integration-actions">
            {suggestions.length > 0 ? (
              <button
                type="button"
                className="stok-primary"
                disabled={pending || !canLink}
                onClick={linkSuggested}
              >
                <iconify-icon
                  icon="lucide:wand-sparkles"
                  aria-hidden="true"
                  style={{ fontSize: "16px" }}
                ></iconify-icon>
                Tautkan {suggestions.length} saran
              </button>
            ) : null}
            <span className="stok-count">{filteredProducts.length} barang</span>
          </div>
        </div>

        <div className="integration-toolbar">
          <div className="stok-field stok-field-search">
            <label className="stok-label" htmlFor="integration-search">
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
                id="integration-search"
                className="stok-input stok-input-search"
                type="search"
                value={search}
                placeholder="Nama atau SKU"
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
          </div>
          <div className="stok-field">
            <label className="stok-label" htmlFor="integration-store">
              Toko
            </label>
            <select
              id="integration-store"
              className="stok-select"
              value={storeFilter}
              onChange={(event) => setStoreFilter(event.target.value)}
            >
              <option value="all">Semua toko</option>
              {data.stores.map((store) => (
                <option key={store.storeId} value={store.storeId}>
                  {store.storeName}
                </option>
              ))}
            </select>
          </div>
          <div className="stok-field">
            <label className="stok-label" htmlFor="integration-status">
              Status
            </label>
            <select
              id="integration-status"
              className="stok-select"
              value={linkFilter}
              onChange={(event) => setLinkFilter(event.target.value)}
            >
              <option value="all">Semua</option>
              <option value="linked">Sudah tertaut</option>
              <option value="unlinked">Belum tertaut</option>
            </select>
          </div>
        </div>

        {filteredProducts.length > 0 ? (
          <>
            <div className="stok-table-scroll">
              <table className="stok-table">
                <caption className="stok-sr-only">
                  Tautan barang Dewandra dengan barang aplikasi stok
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Barang Dewandra</th>
                    <th scope="col">Toko</th>
                    <th scope="col">Barang stok</th>
                    <th scope="col">Faktor</th>
                    <th scope="col" style={{ textAlign: "right" }}>
                      Stok tersedia
                    </th>
                    <th scope="col">Status</th>
                    <th scope="col">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProducts.map((product) => {
                    const store = storeById.get(product.productStoreId);
                    return (
                      <ProductRow
                        key={`${product.productId}-${product.link?.inventoryProductId ?? "none"}`}
                        product={product}
                        store={store}
                        storeLink={store?.link ?? null}
                        inventoryProducts={data.inventoryProducts}
                        canLink={canLink}
                        busy={pending}
                        onLink={(
                          productId,
                          inventoryProductId,
                          conversionFactor,
                        ) =>
                          mutate(
                            {
                              action: "link-product",
                              productId,
                              inventoryProductId,
                              conversionFactor,
                            },
                            `Barang ${product.productName} berhasil ditautkan.`,
                          )
                        }
                        onUnlink={(productId) =>
                          mutate(
                            { action: "unlink-product", productId },
                            `Tautan barang ${product.productName} dilepas.`,
                          )
                        }
                      />
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="stok-table-hint">
              Stok tersedia dihitung dalam satuan barang Dewandra.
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
                Ubah pencarian atau filter status untuk melihat barang lain.
              </p>
            </div>
          </div>
        )}
      </section>

      <p className="stok-table-hint">
        Stok master ada di aplikasi stok. Halaman ini hanya menyimpan tautan dan
        cache stok terakhir.
      </p>
    </div>
  );
}
