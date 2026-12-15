import { useEffect, useRef, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { storeLogos } from "@/config/dewandra";
import { filterRiwayat } from "@/lib/riwayat";
import ReceiptPrint from "@/features/sunlit/receipt-print.jsx";
import { paymentMethodLabel } from "@/features/sunlit/format";

const TYPE_OPTIONS = [
  { value: "all", label: "Semua" },
  { value: "sale", label: "Penjualan" },
  { value: "purchase", label: "Pembelian" },
];

const PERIOD_OPTIONS = [
  { value: "7", label: "7 hari terakhir" },
  { value: "30", label: "30 hari terakhir" },
  { value: "month", label: "Bulan ini" },
];

function formatPrice(value) {
  return "Rp " + value.toLocaleString("id-ID");
}

function statusInfo(transaction) {
  if (transaction.status === "cancelled") {
    return { label: "Dibatalkan", tone: "danger" };
  }
  if (transaction.type === "purchase") {
    return { label: "Diterima", tone: "positive" };
  }
  return { label: "Lunas", tone: "positive" };
}

export default function Page({ data }) {
  const router = useRouter();
  const stores = data.stores;
  const transactions = data.transactions;
  const [typeFilter, setTypeFilter] = useState("all");
  const [storeFilter, setStoreFilter] = useState("all");
  const [periodFilter, setPeriodFilter] = useState("month");
  const [selected, setSelected] = useState(null);
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (selected && !dialog.open) {
      dialog.showModal();
    }
  }, [selected]);

  useEffect(() => {
    if (!selected) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [selected]);

  const filtered = filterRiwayat(transactions, {
    type: typeFilter,
    storeId: storeFilter,
    period: periodFilter,
  });

  const salesTotal = filtered
    .filter(
      (transaction) =>
        transaction.type === "sale" && transaction.status === "paid",
    )
    .reduce((sum, transaction) => sum + transaction.total, 0);
  const purchasesTotal = filtered
    .filter(
      (transaction) =>
        transaction.type === "purchase" && transaction.status === "received",
    )
    .reduce((sum, transaction) => sum + transaction.total, 0);
  const cancelledCount = filtered.filter(
    (transaction) =>
      transaction.type === "sale" && transaction.status === "cancelled",
  ).length;

  const storeLabel =
    storeFilter === "all"
      ? "Semua toko"
      : stores.find((store) => store.id === storeFilter)?.name || "Semua toko";
  const periodLabel =
    PERIOD_OPTIONS.find((option) => option.value === periodFilter)?.label ||
    "Bulan ini";

  function resetFilters() {
    setTypeFilter("all");
    setStoreFilter("all");
    setPeriodFilter("month");
  }

  function closeDialog() {
    setSelected(null);
  }

  const selectedStatus = selected ? statusInfo(selected) : null;

  return (
    <div className="riwayat-root">
      <header className="riwayat-header">
        <div className="riwayat-header-copy">
          <p className="riwayat-kicker">Operasional</p>
          <h1 className="riwayat-title">Riwayat transaksi.</h1>
          <p className="riwayat-lede">
            Telusuri penjualan dan pembelian lima toko, lengkap dengan jejak
            perubahan stok.
          </p>
        </div>
        <div className="riwayat-header-actions">
          <span className="riwayat-chip">
            <iconify-icon
              icon="lucide:database"
              aria-hidden="true"
              style={{ fontSize: "14px" }}
            ></iconify-icon>
            Data database
          </span>
          <button
            type="button"
            className="riwayat-secondary"
            onClick={() => router.invalidate()}
          >
            <iconify-icon
              icon="lucide:refresh-cw"
              aria-hidden="true"
              style={{ fontSize: "14px" }}
            ></iconify-icon>
            Muat ulang
          </button>
          <a className="riwayat-secondary" href="/kasir">
            Buka kasir
            <iconify-icon
              icon="lucide:arrow-right"
              aria-hidden="true"
              style={{ fontSize: "14px" }}
            ></iconify-icon>
          </a>
        </div>
      </header>

      <section
        className="riwayat-filter-panel"
        aria-label="Filter riwayat transaksi"
      >
        <div className="riwayat-filter-grid">
          <div className="riwayat-field">
            <span className="riwayat-label">Jenis</span>
            <div
              className="riwayat-segment"
              role="group"
              aria-label="Jenis transaksi"
            >
              {TYPE_OPTIONS.map((option) => (
                <button
                  type="button"
                  className="riwayat-segment-button"
                  key={option.value}
                  aria-pressed={typeFilter === option.value}
                  onClick={() => setTypeFilter(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="riwayat-field">
            <label className="riwayat-label" htmlFor="riwayat-store">
              Toko
            </label>
            <select
              id="riwayat-store"
              className="riwayat-select"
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

          <div className="riwayat-field">
            <label className="riwayat-label" htmlFor="riwayat-period">
              Periode
            </label>
            <select
              id="riwayat-period"
              className="riwayat-select"
              value={periodFilter}
              onChange={(event) => setPeriodFilter(event.target.value)}
            >
              {PERIOD_OPTIONS.map((option) => (
                <option value={option.value} key={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div className="riwayat-filter-end">
            <button
              type="button"
              className="riwayat-reset"
              onClick={resetFilters}
            >
              Reset filter
            </button>
          </div>
        </div>

        <p
          className="riwayat-filter-summary"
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
            {filtered.length}
          </strong>{" "}
          transaksi · {storeLabel} · {periodLabel}
        </p>
      </section>

      <section className="riwayat-summary" aria-label="Ringkasan transaksi">
        <div className="riwayat-summary-grid">
          <div>
            <p className="riwayat-metric-label">Transaksi</p>
            <p className="riwayat-metric-value">{filtered.length}</p>
            <p className="riwayat-metric-sub">Sesuai filter</p>
          </div>
          <div>
            <p className="riwayat-metric-label">Penjualan</p>
            <p className="riwayat-metric-value">{formatPrice(salesTotal)}</p>
            <p className="riwayat-metric-sub">Transaksi lunas</p>
          </div>
          <div>
            <p className="riwayat-metric-label">Pembelian</p>
            <p className="riwayat-metric-value">
              {formatPrice(purchasesTotal)}
            </p>
            <p className="riwayat-metric-sub">Barang masuk diterima</p>
          </div>
          <div>
            <p className="riwayat-metric-label">Dibatalkan</p>
            <p className="riwayat-metric-value">{cancelledCount}</p>
            <p className="riwayat-metric-sub">Stok tidak berubah</p>
          </div>
        </div>
      </section>

      <section className="riwayat-table-card">
        <div className="riwayat-panel-head">
          <div>
            <h2 className="riwayat-panel-title">Daftar transaksi</h2>
            <p className="riwayat-panel-sub">
              Penjualan dan pembelian terbaru dari toko yang dipilih.
            </p>
          </div>
          <span className="riwayat-count">{filtered.length} transaksi</span>
        </div>

        {filtered.length > 0 ? (
          <>
            <div className="riwayat-table-scroll">
              <table className="riwayat-table">
                <caption className="riwayat-sr-only">
                  Daftar transaksi penjualan dan pembelian
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Invoice</th>
                    <th scope="col">Tanggal</th>
                    <th scope="col">Toko</th>
                    <th scope="col">Jenis</th>
                    <th scope="col">Pihak</th>
                    <th scope="col" style={{ textAlign: "right" }}>
                      Total
                    </th>
                    <th scope="col">Status</th>
                    <th scope="col">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((transaction) => {
                    const status = statusInfo(transaction);
                    const cancelled = transaction.status === "cancelled";
                    return (
                      <tr key={transaction.id}>
                        <td>
                          <span className="riwayat-invoice">
                            {transaction.invoice}
                          </span>
                        </td>
                        <td>{transaction.dateLabel}</td>
                        <td>
                          <span className="store-cell">
                            <img
                              className="store-cell-logo"
                              src={storeLogos[transaction.storeId]}
                              alt=""
                              loading="lazy"
                              decoding="async"
                            />
                            {transaction.store}
                          </span>
                        </td>
                        <td>
                          <span className="riwayat-type">
                            {transaction.type === "sale"
                              ? "Penjualan"
                              : "Pembelian"}
                          </span>
                        </td>
                        <td>{transaction.party}</td>
                        <td
                          className="riwayat-total"
                          data-cancelled={cancelled ? "true" : "false"}
                        >
                          {formatPrice(transaction.total)}
                        </td>
                        <td>
                          <span className="riwayat-status">
                            <iconify-icon
                              className="riwayat-status-icon"
                              data-tone={status.tone}
                              icon={
                                status.tone === "danger"
                                  ? "lucide:x-circle"
                                  : "lucide:circle-check"
                              }
                              aria-hidden="true"
                              style={{ fontSize: "14px" }}
                            ></iconify-icon>
                            {status.label}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="riwayat-detail-button"
                            onClick={() => setSelected(transaction)}
                          >
                            Detail
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="riwayat-table-hint">
              Geser tabel untuk melihat semua kolom.
            </p>
          </>
        ) : (
          <div className="riwayat-empty" role="status">
            <iconify-icon
              icon="lucide:search-x"
              aria-hidden="true"
              style={{
                flex: "0 0 auto",
                fontSize: "24px",
                color: "var(--color-text-muted)",
              }}
            ></iconify-icon>
            <div className="riwayat-empty-copy">
              <h3 className="riwayat-empty-title">Tidak ada transaksi</h3>
              <p className="riwayat-empty-text">
                Ubah jenis, toko, atau periode untuk melihat transaksi lain.
              </p>
              <button
                type="button"
                className="riwayat-reset"
                onClick={resetFilters}
              >
                Reset filter
              </button>
            </div>
          </div>
        )}
      </section>

      <dialog
        ref={dialogRef}
        className="riwayat-dialog"
        aria-labelledby="riwayat-dialog-title"
        onClose={closeDialog}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            event.currentTarget.close();
          }
        }}
      >
        {selected ? (
          <div className="riwayat-dialog-inner">
            <div className="riwayat-dialog-top">
              <span className="riwayat-status">
                <iconify-icon
                  className="riwayat-status-icon"
                  data-tone={selectedStatus.tone}
                  icon={
                    selectedStatus.tone === "danger"
                      ? "lucide:x-circle"
                      : "lucide:circle-check"
                  }
                  aria-hidden="true"
                  style={{ fontSize: "14px" }}
                ></iconify-icon>
                {selectedStatus.label}
              </span>
              <button
                type="button"
                className="riwayat-dialog-close"
                aria-label="Tutup detail transaksi"
                onClick={() => dialogRef.current?.close()}
              >
                <iconify-icon
                  icon="lucide:x"
                  aria-hidden="true"
                  style={{ fontSize: "18px" }}
                ></iconify-icon>
              </button>
            </div>

            <h2 className="riwayat-dialog-title" id="riwayat-dialog-title">
              {selected.invoice}
            </h2>
            <p className="riwayat-dialog-sub">
              {selected.type === "sale" ? "Penjualan" : "Pembelian"} ·{" "}
              {selected.store}
            </p>

            <dl className="riwayat-dialog-meta">
              <dt>Tanggal</dt>
              <dd>{selected.dateLabel}</dd>
              <dt>{selected.type === "sale" ? "Kasir" : "Pemasok"}</dt>
              <dd>{selected.party}</dd>
              <dt>Metode bayar</dt>
              <dd>{paymentMethodLabel(selected.paymentMethod)}</dd>
              <dt>Status</dt>
              <dd>{selectedStatus.label}</dd>
            </dl>

            <div className="riwayat-items">
              {selected.items.map((item) => (
                <div className="riwayat-item" key={item.name}>
                  <div className="riwayat-item-copy">
                    <span className="riwayat-item-name">{item.name}</span>
                    <span className="riwayat-item-meta">
                      {item.qty} × {formatPrice(item.price)} / {item.unit}
                    </span>
                  </div>
                  <span className="riwayat-item-subtotal">
                    {formatPrice(item.subtotal)}
                  </span>
                </div>
              ))}
            </div>

            {selected.discount > 0 ? (
              <div className="riwayat-dialog-summary">
                <div className="riwayat-dialog-summary-row">
                  <span>Subtotal</span>
                  <strong>
                    {formatPrice(selected.total + selected.discount)}
                  </strong>
                </div>
                <div className="riwayat-dialog-summary-row">
                  <span>Diskon</span>
                  <strong>-{formatPrice(selected.discount)}</strong>
                </div>
              </div>
            ) : null}

            <div className="riwayat-dialog-total">
              <span className="riwayat-dialog-total-label">Total</span>
              <span className="riwayat-dialog-total-value">
                {formatPrice(selected.total)}
              </span>
            </div>

            <div className="riwayat-dialog-actions">
              <button
                type="button"
                className="riwayat-print"
                onClick={() => window.print()}
              >
                <iconify-icon
                  icon="lucide:printer"
                  aria-hidden="true"
                  style={{ fontSize: "15px" }}
                ></iconify-icon>
                {selected.type === "sale" ? "Cetak struk" : "Cetak bukti"}
              </button>
            </div>

            <h3 className="riwayat-stock-heading">Jejak perubahan stok</h3>
            {selected.stockMoves.length > 0 ? (
              <ul className="riwayat-stock-list">
                {selected.stockMoves.map((move) => (
                  <li className="riwayat-stock-item" key={move.product}>
                    <div className="riwayat-stock-copy">
                      <span className="riwayat-stock-name">{move.product}</span>
                      <span className="riwayat-stock-note">
                        {move.note} · stok akhir {move.after}
                      </span>
                    </div>
                    <span
                      className="riwayat-stock-change"
                      data-tone={move.change > 0 ? "positive" : "negative"}
                    >
                      {move.change > 0 ? "+" + move.change : move.change}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="riwayat-stock-empty">
                Transaksi dibatalkan. Tidak ada perubahan stok yang tercatat.
              </p>
            )}
          </div>
        ) : null}
      </dialog>
      <ReceiptPrint
        data={
          selected
            ? {
                title:
                  selected.type === "sale"
                    ? "Struk Penjualan"
                    : "Bukti Pembelian",
                invoice: selected.invoice,
                dateLabel: selected.dateLabel,
                store: selected.store,
                partyLabel: selected.type === "sale" ? "Kasir" : "Pemasok",
                party: selected.party,
                paymentMethod: selected.paymentMethod,
                items: selected.items,
                subtotal: selected.total + selected.discount,
                discount: selected.discount,
                total: selected.total,
                note:
                  selected.status === "cancelled"
                    ? "Transaksi dibatalkan. Stok tidak berubah."
                    : undefined,
              }
            : null
        }
      />
    </div>
  );
}
