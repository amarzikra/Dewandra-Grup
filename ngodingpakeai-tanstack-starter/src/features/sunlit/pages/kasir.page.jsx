import { useEffect, useRef, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { companyProfile, storeLogos } from "@/config/dewandra";
import BarcodeScanner from "@/features/sunlit/barcode-scanner.jsx";

function formatPrice(value) {
  return "Rp " + value.toLocaleString("id-ID");
}

function formatDateTime(date) {
  return date.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function Page({ catalog }) {
  const router = useRouter();
  const stores = catalog?.stores ?? [];
  const products = catalog?.products ?? [];
  const [storeId, setStoreId] = useState(stores[0]?.id ?? "");
  const [search, setSearch] = useState("");
  const [barcode, setBarcode] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [cart, setCart] = useState([]);
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [amountPaid, setAmountPaid] = useState("");
  const [cancelConfirm, setCancelConfirm] = useState(false);
  const [notice, setNotice] = useState("");
  const [receipt, setReceipt] = useState(null);
  const [saving, setSaving] = useState(false);
  const saleRequestIdRef = useRef(null);
  const receiptDialogRef = useRef(null);

  useEffect(() => {
    const dialog = receiptDialogRef.current;
    if (!dialog) return;
    if (receipt && !dialog.open) {
      dialog.showModal();
    }
  }, [receipt]);

  useEffect(() => {
    if (!receipt) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [receipt]);

  const selectedStore = stores.find((store) => store.id === storeId) || {
    id: "",
    name: "-",
    slug: "",
  };
  const storeProducts = products.filter(
    (product) => product.storeId === storeId,
  );
  const normalizedSearch = search.trim().toLowerCase();
  const filteredProducts = storeProducts.filter((product) => {
    if (!normalizedSearch) return true;
    return [product.name, product.sku, product.barcode ?? ""]
      .join(" ")
      .toLowerCase()
      .includes(normalizedSearch);
  });

  const cartLines = cart
    .map((item) => {
      const product = products.find(
        (candidate) => candidate.id === item.productId,
      );
      if (!product) return null;
      return {
        ...item,
        product,
        subtotal: product.price * item.qty,
      };
    })
    .filter(Boolean);

  const total = cartLines.reduce((sum, line) => sum + line.subtotal, 0);
  const itemCount = cartLines.reduce((sum, line) => sum + line.qty, 0);
  const paidAmount = Number(amountPaid) || 0;
  const change = paidAmount - total;
  const cashReady =
    paymentMethod === "transfer" || (paidAmount >= total && paidAmount > 0);
  const canSave = cartLines.length > 0 && !saving && cashReady;
  const saveReason = saving
    ? "Menyimpan transaksi dan mengurangi stok..."
    : cartLines.length === 0
      ? "Tambahkan barang untuk memulai transaksi."
      : paymentMethod === "cash" && paidAmount <= 0
        ? "Masukkan uang diterima terlebih dahulu."
        : paymentMethod === "cash" && paidAmount < total
          ? "Uang diterima belum cukup."
          : "Stok akan dikurangi melalui aplikasi stok.";

  function currentRequestId() {
    if (!saleRequestIdRef.current) {
      saleRequestIdRef.current = crypto.randomUUID();
    }
    return saleRequestIdRef.current;
  }

  function resetRequestId() {
    saleRequestIdRef.current = crypto.randomUUID();
  }

  function addToCart(product) {
    if (saving) return;
    if (!product.inventoryLinked) {
      setNotice("Produk " + product.name + " belum tertaut ke aplikasi stok.");
      return;
    }
    if (product.stock <= 0) {
      setNotice("Stok " + product.name + " habis.");
      return;
    }
    const existing = cart.find((item) => item.productId === product.id);
    const currentQty = existing ? existing.qty : 0;
    if (currentQty >= product.stock) {
      setNotice("Jumlah " + product.name + " melebihi stok tersedia.");
      return;
    }
    setNotice("");
    resetRequestId();
    if (existing) {
      setCart((previous) =>
        previous.map((item) =>
          item.productId === product.id ? { ...item, qty: item.qty + 1 } : item,
        ),
      );
    } else {
      setCart((previous) => [...previous, { productId: product.id, qty: 1 }]);
    }
  }

  function addByCode(rawCode) {
    const code = (rawCode ?? "").trim().toLowerCase();
    if (!code) {
      setNotice("Masukkan barcode atau SKU terlebih dahulu.");
      return;
    }
    const product = storeProducts.find(
      (candidate) =>
        (candidate.barcode ?? "").toLowerCase() === code ||
        candidate.sku.toLowerCase() === code,
    );
    if (!product) {
      setNotice("Barcode tidak ditemukan di " + selectedStore.name + ".");
      return;
    }
    addToCart(product);
    setBarcode("");
  }

  function addByBarcode(event) {
    event.preventDefault();
    addByCode(barcode);
  }

  function handleScan(rawValue) {
    setBarcode("");
    addByCode(rawValue);
  }

  function setQty(productId, nextQty) {
    if (saving) return;
    const product = products.find((candidate) => candidate.id === productId);
    if (!product) return;
    const qty = Math.max(0, Math.min(product.stock, Number(nextQty) || 0));
    resetRequestId();
    if (qty === 0) {
      setCart((previous) =>
        previous.filter((item) => item.productId !== productId),
      );
      return;
    }
    setCart((previous) =>
      previous.map((item) =>
        item.productId === productId ? { ...item, qty } : item,
      ),
    );
  }

  function removeLine(productId) {
    if (saving) return;
    resetRequestId();
    setCart((previous) =>
      previous.filter((item) => item.productId !== productId),
    );
  }

  function confirmCancel() {
    if (saving) return;
    resetRequestId();
    setCart([]);
    setAmountPaid("");
    setPaymentMethod("cash");
    setCancelConfirm(false);
    setNotice("Transaksi dibatalkan; stok tidak berubah.");
  }

  async function saveTransaction() {
    if (!canSave) return;
    setSaving(true);
    setNotice("");

    try {
      const response = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: currentRequestId(),
          storeId,
          paymentMethod,
          amountPaid: paymentMethod === "transfer" ? total : paidAmount,
          items: cartLines.map((line) => ({
            productId: line.product.id,
            qty: line.qty,
          })),
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(payload?.error?.message || "Transaksi gagal disimpan.");

      const sale = payload?.data;
      if (!sale) throw new Error("Respons transaksi tidak valid.");

      setReceipt({
        invoice: sale.invoiceNumber,
        dateTime: formatDateTime(new Date(sale.saleDate)),
        store: sale.storeName,
        cashier: sale.cashierName,
        items: sale.items.map((item) => ({
          id: item.productId,
          name: item.productName,
          qty: item.qty,
          price: item.unitPrice,
          subtotal: item.subtotal,
          unit: item.unit,
        })),
        total: sale.totalAmount,
        paymentMethod: sale.paymentMethod,
        paid: sale.amountPaid,
        change: sale.changeAmount,
      });
      setCart([]);
      setAmountPaid("");
      setPaymentMethod("cash");
      setCancelConfirm(false);
      resetRequestId();
      void router.invalidate().catch(() => {});
    } catch (error) {
      setNotice(error.message || "Transaksi gagal disimpan.");
    } finally {
      setSaving(false);
    }
  }

  function handleStoreChange(nextStoreId) {
    if (saving) return;
    if (cart.length > 0) {
      setNotice("Toko diubah; keranjang dikosongkan.");
    }
    resetRequestId();
    setStoreId(nextStoreId);
    setCart([]);
    setAmountPaid("");
    setPaymentMethod("cash");
    setCancelConfirm(false);
    setSearch("");
    setBarcode("");
  }

  return (
    <div className="kasir-root">
      <header className="kasir-header">
        <div className="kasir-header-copy">
          <p className="kasir-kicker">Ruang kasir</p>
          <h1 className="kasir-title">Kasir</h1>
          <p className="kasir-lede">
            Catat penjualan dan kurangi stok langsung di aplikasi stok.
          </p>
        </div>
        <div className="kasir-header-actions">
          <div className="kasir-store-field">
            <label className="kasir-label" htmlFor="kasir-store">
              Toko kasir
            </label>
            <select
              id="kasir-store"
              className="kasir-select"
              value={storeId}
              onChange={(event) => handleStoreChange(event.target.value)}
            >
              {stores.map((store) => (
                <option value={store.id} key={store.id}>
                  {store.name}
                </option>
              ))}
            </select>
          </div>
          <span className="kasir-chip">
            <iconify-icon
              icon={
                catalog?.stockSource === "live"
                  ? "lucide:radio"
                  : "lucide:database"
              }
              aria-hidden="true"
              style={{ fontSize: "14px" }}
            ></iconify-icon>
            {catalog?.stockSource === "live" ? "Stok live" : "Cache stok"}
          </span>
        </div>
      </header>

      {catalog?.stockSource !== "live" ? (
        <div className="integration-banner">
          <iconify-icon
            icon="lucide:info"
            aria-hidden="true"
            style={{ flex: "0 0 auto", fontSize: "16px" }}
          ></iconify-icon>
          {catalog?.stockMessage ??
            "Stok sementara memakai data cache dari aplikasi stok."}
        </div>
      ) : null}

      <div className="kasir-grid">
        <section className="kasir-panel">
          <div className="kasir-panel-head">
            <div className="kasir-store-heading">
              <img
                className="kasir-store-logo"
                src={storeLogos[storeId]}
                alt=""
                decoding="async"
              />
              <div>
                <h2 className="kasir-panel-title">Barang</h2>
                <p className="kasir-lede">{selectedStore.name}</p>
              </div>
            </div>
            <span className="kasir-count">
              {filteredProducts.length} barang
            </span>
          </div>

          <form className="kasir-barcode" onSubmit={addByBarcode}>
            <div className="kasir-barcode-field">
              <label className="kasir-label" htmlFor="kasir-barcode">
                Pindai / ketik barcode
              </label>
              <input
                id="kasir-barcode"
                className="kasir-input"
                type="text"
                autoComplete="off"
                value={barcode}
                placeholder="Contoh: BGN-001"
                onChange={(event) => setBarcode(event.target.value)}
              />
            </div>
            <div className="kasir-barcode-actions">
              <button type="submit" className="kasir-barcode-add">
                <iconify-icon
                  icon="lucide:scan-line"
                  aria-hidden="true"
                  style={{ fontSize: "16px" }}
                ></iconify-icon>
                Tambah
              </button>
              <button
                type="button"
                className="kasir-barcode-add kasir-barcode-scan"
                onClick={() => setScannerOpen(true)}
              >
                <iconify-icon
                  icon="lucide:camera"
                  aria-hidden="true"
                  style={{ fontSize: "16px" }}
                ></iconify-icon>
                Kamera
              </button>
            </div>
            <p className="kasir-barcode-note">
              Masukkan SKU/kode barang atau gunakan kamera untuk memindai
              barcode.
            </p>
          </form>

          <div className="kasir-search">
            <label className="kasir-label" htmlFor="kasir-search">
              Cari barang
            </label>
            <div className="kasir-search-wrap" style={{ marginTop: "8px" }}>
              <iconify-icon
                className="kasir-search-icon"
                icon="lucide:search"
                aria-hidden="true"
                style={{ fontSize: "18px" }}
              ></iconify-icon>
              <input
                id="kasir-search"
                className="kasir-input kasir-search-input"
                type="search"
                value={search}
                placeholder="Nama barang atau SKU"
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
          </div>

          <div className="kasir-product-list">
            {filteredProducts.length > 0 ? (
              filteredProducts.map((product) => {
                const isUnlinked = !product.inventoryLinked;
                const isLow =
                  !isUnlinked &&
                  product.stock > 0 &&
                  product.stock <= product.minStock;
                const isOut = !isUnlinked && product.stock === 0;
                return (
                  <div className="kasir-product-row" key={product.id}>
                    <div className="kasir-product-copy">
                      <span className="kasir-product-name">{product.name}</span>
                      <span className="kasir-product-meta">
                        {product.sku} ·{" "}
                        <span
                          className="kasir-stock"
                          data-tone={
                            isUnlinked
                              ? "warning"
                              : isOut
                                ? "danger"
                                : isLow
                                  ? "warning"
                                  : "neutral"
                          }
                        >
                          {isUnlinked
                            ? "Belum tertaut"
                            : isOut
                              ? "Habis"
                              : "Stok " + product.stock}
                        </span>
                      </span>
                    </div>
                    <span className="kasir-price-cell">
                      {formatPrice(product.price)}
                    </span>
                    <button
                      type="button"
                      className="kasir-add"
                      disabled={saving || isOut || isUnlinked}
                      onClick={() => addToCart(product)}
                    >
                      <iconify-icon
                        icon="lucide:plus"
                        aria-hidden="true"
                        style={{ fontSize: "14px" }}
                      ></iconify-icon>
                      {isUnlinked ? "Belum" : isOut ? "Habis" : "Tambah"}
                    </button>
                  </div>
                );
              })
            ) : (
              <div className="kasir-empty">
                <iconify-icon
                  icon="lucide:search-x"
                  aria-hidden="true"
                  style={{ flex: "0 0 auto", fontSize: "24px" }}
                ></iconify-icon>
                <div className="kasir-empty-copy">
                  <h3 className="kasir-empty-title">Barang tidak ditemukan</h3>
                  <p className="kasir-empty-text">
                    Coba kata kunci lain atau ketik barcode barang.
                  </p>
                </div>
              </div>
            )}
          </div>
        </section>

        <aside className="kasir-panel kasir-cart">
          <div className="kasir-panel-head">
            <h2 className="kasir-panel-title">Keranjang</h2>
            <div className="kasir-cart-head-actions">
              <span className="kasir-count">{itemCount} item</span>
              {cartLines.length > 0 ? (
                <button
                  type="button"
                  className="kasir-cancel-link"
                  disabled={saving}
                  onClick={() => setCancelConfirm(true)}
                >
                  Batalkan
                </button>
              ) : null}
            </div>
          </div>

          {cancelConfirm ? (
            <div className="kasir-cancel-confirm" role="status">
              <p className="kasir-cancel-text">
                Batalkan transaksi? Stok tidak akan berubah.
              </p>
              <div className="kasir-cancel-actions">
                <button
                  type="button"
                  className="kasir-cancel-danger"
                  onClick={confirmCancel}
                >
                  Ya, batalkan
                </button>
                <button
                  type="button"
                  className="kasir-cancel-keep"
                  onClick={() => setCancelConfirm(false)}
                >
                  Lanjutkan
                </button>
              </div>
            </div>
          ) : null}

          {cartLines.length === 0 ? (
            <div className="kasir-cart-empty">
              <iconify-icon
                icon="lucide:shopping-cart"
                aria-hidden="true"
                style={{
                  flex: "0 0 auto",
                  fontSize: "26px",
                  color: "var(--color-text-muted)",
                }}
              ></iconify-icon>
              <div className="kasir-cart-empty-copy">
                <h3 className="kasir-cart-empty-title">
                  Keranjang masih kosong
                </h3>
                <p className="kasir-cart-empty-text">
                  Pilih barang dari daftar untuk memulai transaksi.
                </p>
              </div>
            </div>
          ) : (
            <>
              <div>
                {cartLines.map((line) => (
                  <div className="kasir-cart-line" key={line.product.id}>
                    <div className="kasir-cart-copy">
                      <span className="kasir-cart-name">
                        {line.product.name}
                      </span>
                      <span className="kasir-cart-meta">
                        {formatPrice(line.product.price)} / {line.product.unit}
                      </span>
                    </div>
                    <span className="kasir-cart-subtotal">
                      {formatPrice(line.subtotal)}
                    </span>
                    <div className="kasir-cart-controls">
                      <button
                        type="button"
                        className="kasir-qty-button"
                        aria-label={"Kurangi jumlah " + line.product.name}
                        disabled={saving}
                        onClick={() => setQty(line.product.id, line.qty - 1)}
                      >
                        <iconify-icon
                          icon="lucide:minus"
                          aria-hidden="true"
                          style={{ fontSize: "14px" }}
                        ></iconify-icon>
                      </button>
                      <span className="kasir-qty" aria-live="polite">
                        {line.qty}
                      </span>
                      <button
                        type="button"
                        className="kasir-qty-button"
                        aria-label={"Tambah jumlah " + line.product.name}
                        disabled={saving || line.qty >= line.product.stock}
                        onClick={() => setQty(line.product.id, line.qty + 1)}
                      >
                        <iconify-icon
                          icon="lucide:plus"
                          aria-hidden="true"
                          style={{ fontSize: "14px" }}
                        ></iconify-icon>
                      </button>
                      <button
                        type="button"
                        className="kasir-remove"
                        aria-label={"Hapus " + line.product.name}
                        disabled={saving}
                        onClick={() => removeLine(line.product.id)}
                      >
                        <iconify-icon
                          icon="lucide:x"
                          aria-hidden="true"
                          style={{ fontSize: "14px" }}
                        ></iconify-icon>
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="kasir-totals">
                <div className="kasir-total-row">
                  <span className="kasir-total-label">Total</span>
                  <span className="kasir-total-value">
                    {formatPrice(total)}
                  </span>
                </div>
              </div>

              <div className="kasir-payment">
                <h3 className="kasir-payment-title">Pembayaran</h3>
                <div className="kasir-methods">
                  <button
                    type="button"
                    className="kasir-method"
                    aria-pressed={paymentMethod === "cash"}
                    disabled={saving}
                    onClick={() => setPaymentMethod("cash")}
                  >
                    Tunai
                  </button>
                  <button
                    type="button"
                    className="kasir-method"
                    aria-pressed={paymentMethod === "transfer"}
                    disabled={saving}
                    onClick={() => setPaymentMethod("transfer")}
                  >
                    Transfer
                  </button>
                </div>

                {paymentMethod === "cash" ? (
                  <div className="kasir-cash">
                    <div className="kasir-amount-row">
                      <div className="kasir-amount-field">
                        <label className="kasir-label" htmlFor="kasir-amount">
                          Uang diterima
                        </label>
                        <input
                          id="kasir-amount"
                          className="kasir-input"
                          type="number"
                          inputMode="numeric"
                          min="0"
                          disabled={saving}
                          value={amountPaid}
                          placeholder="0"
                          onChange={(event) =>
                            setAmountPaid(event.target.value)
                          }
                        />
                      </div>
                      <button
                        type="button"
                        className="kasir-exact"
                        disabled={saving}
                        onClick={() => setAmountPaid(String(total))}
                      >
                        Uang pas
                      </button>
                    </div>
                    <p
                      className="kasir-change"
                      data-tone={
                        paidAmount >= total && paidAmount > 0
                          ? "positive"
                          : paidAmount > 0 && paidAmount < total
                            ? "danger"
                            : "neutral"
                      }
                    >
                      {paidAmount === 0
                        ? "Masukkan uang diterima."
                        : paidAmount < total
                          ? "Kurang " + formatPrice(total - paidAmount) + "."
                          : "Kembalian " + formatPrice(change) + "."}
                    </p>
                  </div>
                ) : (
                  <div className="kasir-transfer-note">
                    <p>
                      Transfer dicatat sebesar total. Konfirmasi pembayaran
                      dilakukan manual.
                    </p>
                    <ul className="kasir-transfer-banks">
                      {companyProfile.bankAccounts.map((account) => (
                        <li key={account.label}>
                          <strong>{account.label}</strong> {account.number}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <button
                  type="button"
                  className="kasir-save"
                  disabled={!canSave}
                  onClick={saveTransaction}
                >
                  <iconify-icon
                    icon="lucide:check"
                    aria-hidden="true"
                    style={{ fontSize: "18px" }}
                  ></iconify-icon>
                  {saving ? "Menyimpan..." : "Simpan transaksi"}
                </button>
                <p className="kasir-save-note">{saveReason}</p>
              </div>
            </>
          )}
        </aside>
      </div>

      <p className="kasir-sample-note">
        <iconify-icon
          icon="lucide:info"
          aria-hidden="true"
          style={{ flex: "0 0 auto", fontSize: "14px" }}
        ></iconify-icon>
        Menyimpan transaksi akan mengurangi stok di aplikasi stok dan mencatat
        penjualan di riwayat.
      </p>

      <div
        className="kasir-toast-region"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {notice ? (
          <div className="kasir-toast">
            <iconify-icon
              icon="lucide:info"
              aria-hidden="true"
              style={{
                flex: "0 0 auto",
                fontSize: "18px",
                color: "var(--color-accent-text)",
              }}
            ></iconify-icon>
            <div className="kasir-toast-copy">
              <span className="kasir-toast-title">Pemberitahuan</span>
              <span className="kasir-toast-text">{notice}</span>
            </div>
            <button
              type="button"
              className="kasir-toast-close"
              aria-label="Tutup pemberitahuan"
              onClick={() => setNotice("")}
            >
              <iconify-icon
                icon="lucide:x"
                aria-hidden="true"
                style={{ fontSize: "16px" }}
              ></iconify-icon>
            </button>
          </div>
        ) : null}
      </div>

      <dialog
        ref={receiptDialogRef}
        className="kasir-receipt-dialog"
        aria-labelledby="kasir-receipt-title"
        onClose={() => setReceipt(null)}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            event.currentTarget.close();
          }
        }}
      >
        {receipt ? (
          <div className="kasir-receipt-inner">
            <div className="kasir-receipt-top">
              <div className="kasir-receipt-brand">
                <span className="kasir-receipt-mark" aria-hidden="true">
                  DG
                </span>
                <div>
                  <h2 className="kasir-receipt-title" id="kasir-receipt-title">
                    Dewandra Grup
                  </h2>
                  <p className="kasir-receipt-sub">
                    Struk penjualan · {companyProfile.phoneDisplay}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="kasir-receipt-close"
                aria-label="Tutup struk"
                onClick={() => receiptDialogRef.current?.close()}
              >
                <iconify-icon
                  icon="lucide:x"
                  aria-hidden="true"
                  style={{ fontSize: "18px" }}
                ></iconify-icon>
              </button>
            </div>

            <dl className="kasir-receipt-meta">
              <dt>No. invoice</dt>
              <dd>{receipt.invoice}</dd>
              <dt>Tanggal</dt>
              <dd>{receipt.dateTime}</dd>
              <dt>Toko</dt>
              <dd>{receipt.store}</dd>
              <dt>Kasir</dt>
              <dd>{receipt.cashier}</dd>
            </dl>

            <div className="kasir-receipt-items">
              {receipt.items.map((item) => (
                <div className="kasir-receipt-item" key={item.id}>
                  <div className="kasir-receipt-item-copy">
                    <span className="kasir-receipt-item-name">{item.name}</span>
                    <span className="kasir-receipt-item-meta">
                      {item.qty} × {formatPrice(item.price)} / {item.unit}
                    </span>
                  </div>
                  <span className="kasir-receipt-item-subtotal">
                    {formatPrice(item.subtotal)}
                  </span>
                </div>
              ))}
            </div>

            <div className="kasir-receipt-total">
              <span className="kasir-receipt-total-label">Total</span>
              <span className="kasir-receipt-total-value">
                {formatPrice(receipt.total)}
              </span>
            </div>

            <div className="kasir-receipt-pay">
              <div className="kasir-receipt-pay-row">
                <span>Metode</span>
                <strong>
                  {receipt.paymentMethod === "cash" ? "Tunai" : "Transfer"}
                </strong>
              </div>
              <div className="kasir-receipt-pay-row">
                <span>Diterima</span>
                <strong>{formatPrice(receipt.paid)}</strong>
              </div>
              <div className="kasir-receipt-pay-row">
                <span>Kembalian</span>
                <strong>{formatPrice(receipt.change)}</strong>
              </div>
            </div>

            <p className="kasir-receipt-note">
              Transaksi tersimpan dan stok sudah dikurangi di aplikasi stok.
            </p>

            <div className="kasir-receipt-actions">
              <button
                type="button"
                className="kasir-receipt-primary"
                onClick={() => receiptDialogRef.current?.close()}
              >
                Transaksi baru
              </button>
            </div>
          </div>
        ) : null}
      </dialog>
      <BarcodeScanner
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetect={handleScan}
      />
    </div>
  );
}
