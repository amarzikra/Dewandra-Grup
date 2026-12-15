import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { storeLogos } from "@/config/dewandra";

const PANEL_STYLE = {
  background: "var(--color-surface)",
  border: "var(--border-hairline) solid var(--color-border)",
  borderRadius: "var(--radius-card)",
  padding: "var(--space-6)",
};

const H2_STYLE = {
  margin: 0,
  fontFamily: "var(--font-ui)",
  fontSize: "var(--text-heading-sm)",
  fontWeight: "var(--weight-medium)",
  lineHeight: "var(--leading-heading-sm)",
  letterSpacing: "var(--tracking-label)",
  color: "var(--color-text)",
};

const SUBTITLE_STYLE = {
  margin: "var(--space-1) 0 0",
  fontSize: "var(--text-body-sm)",
  lineHeight: "var(--leading-body-sm)",
  color: "var(--color-text-muted)",
};

const LABEL_STYLE = {
  fontSize: "var(--text-label-sm)",
  fontWeight: "var(--weight-semibold)",
  color: "var(--color-text-muted)",
};

const METRIC_SUB_STYLE = {
  fontSize: "var(--text-label-sm)",
  lineHeight: "var(--leading-label-sm)",
  color: "var(--color-text-muted)",
};

function formatRupiah(value) {
  return "Rp " + Math.round(value).toLocaleString("id-ID");
}

function formatCompact(value) {
  return value.toLocaleString("id-ID", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

function formatChartValue(value) {
  if (value >= 1_000_000) {
    return formatCompact(value / 1_000_000) + " jt";
  }
  if (value >= 1_000) {
    return Math.round(value / 1_000).toLocaleString("id-ID") + " rb";
  }
  return Math.round(value).toLocaleString("id-ID");
}

function formatNumber(value) {
  return value.toLocaleString("id-ID");
}

function formatPercent(value) {
  return (
    Math.abs(value).toLocaleString("id-ID", {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }) + "%"
  );
}

function getDelta(current, previous) {
  if (!previous) {
    return null;
  }
  return ((current - previous) / previous) * 100;
}

function Delta({ current, previous, neutral }) {
  const delta = getDelta(current, previous);
  if (delta === null) {
    return <span style={METRIC_SUB_STYLE}>—</span>;
  }
  const tone = neutral ? "neutral" : delta >= 0 ? "positive" : "negative";
  const icon = delta >= 0 ? "lucide:arrow-up-right" : "lucide:arrow-down-right";
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        flexWrap: "wrap",
        gap: "var(--space-1)",
        fontSize: "var(--text-label-sm)",
        lineHeight: "var(--leading-label-sm)",
        color: "var(--color-text-muted)",
      }}
    >
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "2px",
          color: "var(--color-text-soft)",
          fontWeight: "var(--weight-medium)",
        }}
      >
        <iconify-icon
          className="dashboard-delta-icon"
          data-tone={tone}
          icon={icon}
          aria-hidden="true"
          style={{ fontSize: "14px" }}
        ></iconify-icon>
        {formatPercent(delta)}
      </span>
      <span>vs hari sebelumnya</span>
    </span>
  );
}

function Panel({ className, label, children }) {
  const classes = className
    ? "dashboard-panel " + className
    : "dashboard-panel";
  return (
    <section className={classes} aria-label={label} style={PANEL_STYLE}>
      {children}
    </section>
  );
}

function Metric({ label, value, sub }) {
  return (
    <div className="dashboard-metric">
      <p style={{ margin: 0, ...LABEL_STYLE }}>{label}</p>
      <p
        style={{
          margin: "var(--space-2) 0 0",
          fontFamily: "var(--font-ui)",
          fontSize: "var(--text-heading-sm)",
          fontWeight: "var(--weight-medium)",
          lineHeight: "var(--leading-heading-sm)",
          letterSpacing: "var(--tracking-label)",
          color: "var(--color-text)",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {value}
      </p>
      <div style={{ marginTop: "var(--space-1)", minHeight: "18px" }}>
        {sub}
      </div>
    </div>
  );
}

function sourceLabel(source) {
  if (source === "live") return "Stok live";
  if (source === "cache") return "Cache stok";
  return "Stok belum tertaut";
}

function FilterBar({
  storeId,
  period,
  stores,
  periods,
  stockSource,
  onStoreChange,
  onPeriodChange,
  storeLabel,
  periodLabel,
}) {
  return (
    <div className="dashboard-filters">
      <div className="dashboard-filter-row">
        <div className="dashboard-filter">
          <label htmlFor="dashboard-store" style={LABEL_STYLE}>
            Toko
          </label>
          <select
            id="dashboard-store"
            className="dashboard-select"
            value={storeId}
            onChange={(event) => onStoreChange(event.target.value)}
          >
            <option value="all">Semua toko</option>
            {stores.map((store) => (
              <option key={store.id} value={store.id}>
                {store.name}
              </option>
            ))}
          </select>
        </div>
        <div className="dashboard-filter">
          <label htmlFor="dashboard-period" style={LABEL_STYLE}>
            Hari
          </label>
          <select
            id="dashboard-period"
            className="dashboard-select"
            value={period}
            onChange={(event) => onPeriodChange(event.target.value)}
          >
            {periods.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <span className="dashboard-sample-chip">
          <iconify-icon
            icon={stockSource === "live" ? "lucide:radio" : "lucide:database"}
            aria-hidden="true"
            style={{ fontSize: "14px" }}
          ></iconify-icon>
          {sourceLabel(stockSource)}
        </span>
      </div>
      <p
        className="dashboard-filter-summary"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        Menampilkan{" "}
        <strong
          style={{
            color: "var(--color-text)",
            fontWeight: "var(--weight-semibold)",
          }}
        >
          {storeLabel}
        </strong>{" "}
        - {periodLabel}
      </p>
    </div>
  );
}

function SummaryCard({ stores, periodIndex }) {
  const previousIndex = Math.max(0, periodIndex - 1);
  const totals = stores.reduce(
    (acc, store) => ({
      sales: acc.sales + store.sales[periodIndex],
      purchases: acc.purchases + store.purchases[periodIndex],
      transactions: acc.transactions + store.transactions[periodIndex],
      previousSales: acc.previousSales + store.sales[previousIndex],
      previousPurchases: acc.previousPurchases + store.purchases[previousIndex],
      previousTransactions:
        acc.previousTransactions + store.transactions[previousIndex],
      inventory: acc.inventory + store.inventory,
      unlinkedProducts: acc.unlinkedProducts + store.unlinkedProducts,
    }),
    {
      sales: 0,
      purchases: 0,
      transactions: 0,
      previousSales: 0,
      previousPurchases: 0,
      previousTransactions: 0,
      inventory: 0,
      unlinkedProducts: 0,
    },
  );

  return (
    <Panel className="dashboard-summary" label="Ringkasan harian">
      <div className="dashboard-summary-grid">
        <Metric
          label="Penjualan"
          value={formatRupiah(totals.sales)}
          sub={<Delta current={totals.sales} previous={totals.previousSales} />}
        />
        <Metric
          label="Pembelian"
          value={formatRupiah(totals.purchases)}
          sub={
            <Delta
              current={totals.purchases}
              previous={totals.previousPurchases}
              neutral
            />
          }
        />
        <Metric
          label="Nilai persediaan"
          value={formatRupiah(totals.inventory)}
          sub={
            <span style={METRIC_SUB_STYLE}>
              Nilai stok tertaut saat ini
              {totals.unlinkedProducts > 0
                ? " - " + totals.unlinkedProducts + " produk belum tertaut"
                : ""}
            </span>
          }
        />
        <Metric
          label="Transaksi"
          value={formatNumber(totals.transactions)}
          sub={
            <Delta
              current={totals.transactions}
              previous={totals.previousTransactions}
            />
          }
        />
      </div>
    </Panel>
  );
}

function ChartCard({ stores, days, periodIndex, storeLabel }) {
  const values = days.map((_, index) =>
    stores.reduce((sum, store) => sum + store.sales[index], 0),
  );
  const max = Math.max(...values, 1);
  const currentDay = days[periodIndex];
  const accessibleSummary = days
    .map((day, index) => day + ": " + formatRupiah(values[index]))
    .join("; ");

  return (
    <Panel className="dashboard-chart">
      <div className="dashboard-section-head">
        <div>
          <h2 style={H2_STYLE}>Tren penjualan</h2>
          <p style={SUBTITLE_STYLE}>6 hari terakhir · {storeLabel}</p>
        </div>
        <div className="dashboard-legend" aria-hidden="true">
          <span className="dashboard-legend-item">
            <span
              className="dashboard-legend-swatch"
              data-current="true"
            ></span>
            Hari dipilih
          </span>
          <span className="dashboard-legend-item">
            <span className="dashboard-legend-swatch"></span>
            Hari lain
          </span>
        </div>
      </div>

      <p className="dashboard-sr-only">
        Tren penjualan {storeLabel} enam hari terakhir. {accessibleSummary}.
        Hari dipilih: {currentDay}.
      </p>

      <div className="dashboard-chart-plot" aria-hidden="true">
        {values.map((value, index) => {
          const percentage = Math.max(4, (value / max) * 100);
          const isCurrent = index === periodIndex;
          return (
            <div className="dashboard-chart-col" key={days[index]}>
              <div className="dashboard-chart-track">
                <div
                  className="dashboard-chart-bar-wrap"
                  style={{ height: percentage + "%" }}
                >
                  <span
                    className="dashboard-chart-value"
                    data-current={isCurrent ? "true" : "false"}
                  >
                    {formatChartValue(value)}
                  </span>
                  <div
                    className="dashboard-chart-bar"
                    data-current={isCurrent ? "true" : "false"}
                  ></div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="dashboard-chart-months" aria-hidden="true">
        {days.map((day, index) => (
          <span
            className="dashboard-chart-month"
            data-current={index === periodIndex ? "true" : "false"}
            key={day}
          >
            {day}
          </span>
        ))}
      </div>
      <p className="dashboard-chart-caption">
        Nilai penjualan per hari dalam rupiah.
      </p>
    </Panel>
  );
}

function AttentionCard({ stores, storeLabel, onAction }) {
  const alerts = stores.filter(
    (store) => store.lowStock > 0 || store.unlinkedProducts > 0,
  );

  return (
    <Panel className="dashboard-attention">
      <div className="dashboard-section-head">
        <div>
          <h2
            style={{
              ...H2_STYLE,
              display: "flex",
              alignItems: "center",
              gap: "var(--space-2)",
            }}
          >
            <iconify-icon
              icon="lucide:triangle-alert"
              aria-hidden="true"
              style={{ fontSize: "18px", color: "var(--color-warning)" }}
            ></iconify-icon>
            Perlu perhatian
          </h2>
          <p style={SUBTITLE_STYLE}>Barang di bawah batas minimum.</p>
        </div>
        {alerts.length > 0 ? (
          <span className="dashboard-scope-chip">{alerts.length} toko</span>
        ) : null}
      </div>

      <div className="dashboard-alert-list">
        {alerts.length > 0 ? (
          alerts.map((store) => (
            <div className="dashboard-alert-row" key={store.id}>
              <div style={{ minWidth: 0 }}>
                <p
                  style={{
                    margin: 0,
                    fontSize: "var(--text-body-sm)",
                    fontWeight: "var(--weight-medium)",
                    color: "var(--color-text)",
                  }}
                >
                  {store.name}
                </p>
                <p
                  style={{
                    margin: "2px 0 0",
                    fontSize: "var(--text-label-sm)",
                    lineHeight: "var(--leading-label-sm)",
                    color: "var(--color-text-muted)",
                  }}
                >
                  {[
                    store.lowStock > 0
                      ? store.lowStock + " barang di bawah stok minimum"
                      : null,
                    store.unlinkedProducts > 0
                      ? store.unlinkedProducts + " produk belum tertaut"
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" - ")}
                </p>
              </div>
              <span className="dashboard-status-chip">
                <iconify-icon
                  className="dashboard-status-icon"
                  data-tone="warning"
                  icon="lucide:triangle-alert"
                  aria-hidden="true"
                  style={{ fontSize: "14px" }}
                ></iconify-icon>
                {store.lowStock > 0
                  ? store.lowStock + " barang"
                  : store.unlinkedProducts + " produk"}
              </span>
            </div>
          ))
        ) : (
          <div className="dashboard-empty">
            <iconify-icon
              icon="lucide:circle-check"
              aria-hidden="true"
              style={{
                fontSize: "20px",
                color: "var(--color-positive)",
                flex: "0 0 auto",
              }}
            ></iconify-icon>
            <div>
              <p
                style={{
                  margin: 0,
                  fontSize: "var(--text-body-sm)",
                  fontWeight: "var(--weight-medium)",
                  color: "var(--color-text)",
                }}
              >
                Semua stok aman
              </p>
              <p
                style={{
                  margin: "2px 0 0",
                  fontSize: "var(--text-label-sm)",
                  lineHeight: "var(--leading-label-sm)",
                  color: "var(--color-text-muted)",
                }}
              >
                Tidak ada barang di bawah batas minimum untuk {storeLabel}.
              </p>
            </div>
          </div>
        )}
      </div>

      <button
        type="button"
        className="dashboard-secondary"
        onClick={onAction}
        style={{ marginTop: "auto" }}
      >
        Lihat stok
        <iconify-icon
          icon="lucide:arrow-right"
          aria-hidden="true"
          style={{ fontSize: "14px" }}
        ></iconify-icon>
      </button>
    </Panel>
  );
}

function StoreLedger({ stores, periodIndex, storeLabel }) {
  return (
    <Panel className="dashboard-ledger-card">
      <div className="dashboard-section-head">
        <div>
          <h2 style={H2_STYLE}>Kinerja lima toko</h2>
          <p style={SUBTITLE_STYLE}>
            Penjualan dan pembelian pada hari terpilih; nilai stok saat ini.
          </p>
        </div>
        <span className="dashboard-scope-chip">{storeLabel}</span>
      </div>

      <div className="dashboard-ledger-scroll">
        <table className="dashboard-ledger">
          <caption className="dashboard-sr-only">
            Ringkasan penjualan, pembelian, nilai stok, dan status lima toko
          </caption>
          <thead>
            <tr>
              <th scope="col">Toko</th>
              <th scope="col" style={{ textAlign: "right" }}>
                Penjualan
              </th>
              <th scope="col" style={{ textAlign: "right" }}>
                Pembelian
              </th>
              <th scope="col" style={{ textAlign: "right" }}>
                Nilai stok
              </th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {stores.map((store) => {
              const sales = store.sales[periodIndex];
              const purchases = store.purchases[periodIndex];
              const hasAlert = store.lowStock > 0 || store.unlinkedProducts > 0;
              const statusText =
                [
                  store.lowStock > 0
                    ? store.lowStock + " barang menipis"
                    : null,
                  store.unlinkedProducts > 0
                    ? store.unlinkedProducts + " belum tertaut"
                    : null,
                ]
                  .filter(Boolean)
                  .join(" - ") || "Stok aman";
              return (
                <tr key={store.id}>
                  <td>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "var(--space-3)",
                        minWidth: 0,
                      }}
                    >
                      <img
                        className="dashboard-store-logo"
                        src={storeLogos[store.slug]}
                        alt=""
                        loading="lazy"
                        decoding="async"
                      />
                      <div style={{ minWidth: 0 }}>
                        <span
                          style={{
                            display: "block",
                            color: "var(--color-text)",
                            fontWeight: "var(--weight-medium)",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {store.name}
                        </span>
                        <span
                          style={{
                            display: "block",
                            fontSize: "var(--text-label-sm)",
                            color: "var(--color-text-muted)",
                          }}
                        >
                          {store.category}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td
                    style={{
                      textAlign: "right",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {formatRupiah(sales)}
                  </td>
                  <td
                    style={{
                      textAlign: "right",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {formatRupiah(purchases)}
                  </td>
                  <td
                    style={{
                      textAlign: "right",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {formatRupiah(store.inventory)}
                  </td>
                  <td>
                    <span className="dashboard-status-chip">
                      <iconify-icon
                        className="dashboard-status-icon"
                        data-tone={hasAlert ? "warning" : "positive"}
                        icon={
                          hasAlert
                            ? "lucide:triangle-alert"
                            : "lucide:circle-check"
                        }
                        aria-hidden="true"
                        style={{ fontSize: "14px" }}
                      ></iconify-icon>
                      {statusText}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="dashboard-ledger-hint">
        Geser tabel untuk melihat semua kolom.
      </p>
    </Panel>
  );
}

export default function Page({ data }) {
  const stores = data.stores;
  const periods = data.periods;
  const [storeId, setStoreId] = useState("all");
  const [period, setPeriod] = useState(periods[0]?.value ?? "today");
  const navigate = useNavigate();

  const periodOption =
    periods.find((option) => option.value === period) || periods[0];
  const selectedStores =
    storeId === "all" ? stores : stores.filter((store) => store.id === storeId);
  const storeLabel =
    storeId === "all" ? "Semua toko" : selectedStores[0]?.name || "Semua toko";

  function openCashier() {
    navigate({ to: "/kasir" });
  }

  function openStock() {
    navigate({ to: "/stok" });
  }

  return (
    <div
      className="dashboard-root"
      style={{
        minHeight: "100%",
        background: "var(--color-canvas)",
        color: "var(--color-text)",
      }}
    >
      <header className="dashboard-header">
        <div style={{ maxWidth: "640px" }}>
          <h1
            className="dashboard-title"
            style={{
              margin: 0,
              fontWeight: "var(--weight-regular)",
              color: "var(--color-text)",
            }}
          >
            Ringkasan lima toko
          </h1>
          <p
            style={{
              margin: "var(--space-2) 0 0",
              fontSize: "var(--text-body-md)",
              lineHeight: "var(--leading-body-md)",
              color: "var(--color-text-muted)",
              maxWidth: "560px",
            }}
          >
            Pantau penjualan, pembelian, dan nilai persediaan dalam satu layar.
          </p>
        </div>
        <div className="dashboard-actions">
          <button
            type="button"
            className="dashboard-primary"
            onClick={openCashier}
          >
            <iconify-icon
              icon="lucide:plus"
              aria-hidden="true"
              style={{ fontSize: "18px" }}
            ></iconify-icon>
            Catat penjualan
          </button>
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
            "Stok sementara memakai cache. Buka aplikasi stok untuk menyegarkan data."}
        </div>
      ) : null}

      <FilterBar
        storeId={storeId}
        period={period}
        stores={stores}
        periods={periods}
        stockSource={data.stockSource}
        onStoreChange={setStoreId}
        onPeriodChange={setPeriod}
        storeLabel={storeLabel}
        periodLabel={periodOption.short}
      />

      <SummaryCard
        stores={selectedStores}
        periodIndex={periodOption.dayIndex}
      />

      <div className="dashboard-main-grid">
        <ChartCard
          stores={selectedStores}
          days={data.days}
          periodIndex={periodOption.dayIndex}
          storeLabel={storeLabel}
        />
        <AttentionCard
          stores={selectedStores}
          storeLabel={storeLabel}
          onAction={openStock}
        />
      </div>

      <StoreLedger
        stores={selectedStores}
        periodIndex={periodOption.dayIndex}
        storeLabel={storeLabel}
      />

      <p className="dashboard-sample-note">
        <iconify-icon
          icon="lucide:info"
          aria-hidden="true"
          style={{ flex: "0 0 auto", fontSize: "14px" }}
        ></iconify-icon>
        Penjualan dan pembelian berasal dari database Dewandra. Nilai persediaan
        hanya menghitung produk yang sudah tertaut ke aplikasi stok.
      </p>
    </div>
  );
}
