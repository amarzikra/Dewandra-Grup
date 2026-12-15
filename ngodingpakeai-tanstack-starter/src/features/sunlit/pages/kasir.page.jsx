import { useEffect, useRef, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { companyProfile, storeLogos } from "@/config/dewandra";
import BarcodeScanner from "@/features/sunlit/barcode-scanner.jsx";
import { paymentMethodLabel } from "@/features/sunlit/format";
import {
  connectPrinter,
  isSerialSupported,
  printReceipt,
  printTestPage,
  restorePrinter,
} from "@/features/sunlit/printer.js";
import ReceiptPrint from "@/features/sunlit/receipt-print.jsx";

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
  const [discountInput, setDiscountInput] = useState("");
  const [cancelConfirm, setCancelConfirm] = useState(false);
  const [notice, setNotice] = useState("");
  const [receipt, setReceipt] = useState(null);
  const [saving, setSaving] = useState(false);
  const [printerState, setPrinterState] = useState(() =>
    isSerialSupported() ? "checking" : "unsupported",
  );
  const [printerMessage, setPrinterMessage] = useState("");
  const [printing, setPrinting] = useState(false);
  const saleRequestIdRef = useRef(null);
  const receiptDialogRef = useRef(null);
  const recognitionTimerRef = useRef(0);
  const [recognition, setRecognition] = useState(null);

  useEffect(() => () => window.clearTimeout(recognitionTimerRef.current), []);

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

  useEffect(() => {
    if (!isSerialSupported()) return undefined;
    let cancelled = false;
    restorePrinter()
      .then((port) => {
        if (!cancelled) setPrinterState(port ? "ready" : "disconnected");
      })
      .catch(() => {
        if (!cancelled) setPrinterState("disconnected");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isSerialSupported()) return undefined;
    const handleDisconnect = () => {
      setPrinterState("disconnected");
      setPrinterMessage(
        "Koneksi printer terputus. Nyalakan ulang RPP02 lalu hubungkan lagi.",
      );
    };
    navigator.serial.addEventListener("disconnect", handleDisconnect);
    return () => {
      navigator.serial.removeEventListener("disconnect", handleDisconnect);
    };
  }, []);

  const selectedStore = stores.find((store) => store.id === storeId) || {
    id: "",
    name: "-",
    slug: "",
  };
  const receiptData = receipt
    ? {
        title: "Struk Penjualan",
        invoice: receipt.invoice,
        dateLabel: receipt.dateTime,
        store: receipt.store,
        partyLabel: "Kasir",
        party: receipt.cashier,
        paymentLabel: paymentMethodLabel(receipt.paymentMethod),
        items: receipt.items,
        subtotal: receipt.subtotal,
        discount: receipt.discount,
        total: receipt.total,
        paid: receipt.paid,
        change: receipt.change,
      }
    : null;
  const printerStatusLabel =
    printerState === "ready"
      ? "RPP02 siap"
      : printerState === "connecting"
        ? "Menghubungkan..."
        : printerState === "checking"
          ? "Memeriksa..."
          : printerState === "unsupported"
            ? "Browser belum mendukung"
            : "Belum terhubung";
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
      const useRetail = item.mode === "eceran";
      const unit = useRetail ? product.retailUnit : product.unit;
      const priceIsManual = useRetail
        ? product.retailPriceIsManual
        : product.priceIsManual;
      const fixedPrice = useRetail ? product.retailPrice : product.price;
      const unitPrice = priceIsManual
        ? Number(item.unitPrice ?? 0)
        : Number(fixedPrice ?? 0);
      return {
        ...item,
        product,
        unit,
        priceIsManual,
        unitPrice,
        subtotal: unitPrice * item.qty,
      };
    })
    .filter(Boolean);

  const subtotal = cartLines.reduce((sum, line) => sum + line.subtotal, 0);
  const itemCount = cartLines.reduce((sum, line) => sum + line.qty, 0);
  const discountEntered = discountInput.trim() !== "";
  const discountValue = Number(discountInput);
  const discountValid =
    !discountEntered ||
    (Number.isFinite(discountValue) &&
      discountValue >= 0 &&
      discountValue < subtotal);
  const discountAmount = discountEntered && discountValid ? discountValue : 0;
  const total = subtotal - discountAmount;
  const paidAmount = Number(amountPaid) || 0;
  const change = paidAmount - total;
  const cashReady =
    paymentMethod === "transfer" || (paidAmount >= total && paidAmount > 0);
  const manualReady = cartLines.every(
    (line) =>
      !line.priceIsManual ||
      (Number.isFinite(line.unitPrice) && line.unitPrice >= 1),
  );
  const canSave =
    cartLines.length > 0 && !saving && cashReady && discountValid && manualReady;
  const saveReason = saving
    ? "Menyimpan transaksi dan mengurangi stok..."
    : cartLines.length === 0
      ? "Tambahkan barang untuk memulai transaksi."
      : !manualReady
        ? "Isi harga untuk semua barang berharga manual (min. Rp 1)."
        : !discountValid
          ? "Diskon harus lebih kecil dari subtotal transaksi."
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

  function cartKey(productId, mode) {
    return productId + ":" + mode;
  }

  function addToCart(product, mode = "utama") {
    if (saving) return;
    if (mode === "eceran" && !product.retailUnit) {
      setNotice("Produk " + product.name + " tidak punya satuan eceran.");
      return;
    }
    if (!product.inventoryLinked) {
      setNotice("Produk " + product.name + " belum tertaut ke aplikasi stok.");
      return;
    }
    if (product.stock <= 0) {
      setNotice("Stok " + product.name + " habis.");
      return;
    }
    const key = cartKey(product.id, mode);
    const existing = cart.find((item) => item.key === key);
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
          item.key === key ? { ...item, qty: item.qty + 1 } : item,
        ),
      );
    } else {
      const priceIsManual =
        mode === "eceran"
          ? product.retailPriceIsManual
          : product.priceIsManual;
      setCart((previous) => [
        ...previous,
        {
          key,
          productId: product.id,
          mode,
          qty: 1,
          ...(priceIsManual ? { unitPrice: 0 } : {}),
        },
      ]);
    }
  }

  function setUnitPrice(key, value) {
    if (saving) return;
    resetRequestId();
    setCart((previous) =>
      previous.map((item) =>
        item.key === key ? { ...item, unitPrice: Number(value) } : item,
      ),
    );
  }

  function markAdded(product, mode = "utama") {
    const token = crypto.randomUUID();
    setRecognition({
      key: cartKey(product.id, mode),
      productId: product.id,
      name: product.name,
      token,
    });
    window.clearTimeout(recognitionTimerRef.current);
    recognitionTimerRef.current = window.setTimeout(() => {
      setRecognition((current) => (current?.token === token ? null : current));
    }, 6000);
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
    return product;
  }

  function addByBarcode(event) {
    event.preventDefault();
    addByCode(barcode);
  }

  function handleScan(rawValue) {
    setBarcode("");
    const product = addByCode(rawValue);
    if (!product || !product.inventoryLinked || product.stock <= 0) return;
    const existing = cart.find(
      (item) => item.key === cartKey(product.id, "utama"),
    );
    if (!existing || existing.qty < product.stock)
      markAdded(product, "utama");
  }

  function handleRecognizedProduct(productId) {
    if (saving) return;
    const product = products.find((candidate) => candidate.id === productId);
    if (!product) return;
    addToCart(product, "utama");
    markAdded(product, "utama");
  }

  function undoRecognition() {
    if (!recognition || saving) return;
    resetRequestId();
    setCart((previous) =>
      previous
        .map((item) =>
          item.key === recognition.key
            ? { ...item, qty: item.qty - 1 }
            : item,
        )
        .filter((item) => item.qty > 0),
    );
    setNotice(`Penambahan ${recognition.name} dibatalkan.`);
    setRecognition(null);
  }

  function setQty(key, nextQty) {
    if (saving) return;
    const item = cart.find((candidate) => candidate.key === key);
    const product = products.find(
      (candidate) => candidate.id === item?.productId,
    );
    if (!item || !product) return;
    const useRetail = item.mode === "eceran";
    const unit = useRetail ? product.retailUnit : product.unit;
    const priceIsManual = useRetail
      ? product.retailPriceIsManual
      : product.priceIsManual;
    const allowsFraction = priceIsManual || useRetail || unit === "kg";
    const rawQty = allowsFraction
      ? Number(nextQty) || 0
      : Math.round(Number(nextQty) || 0);
    const qty = Math.max(0, Math.min(product.stock, rawQty));
    resetRequestId();
    if (qty === 0) {
      setCart((previous) => previous.filter((line) => line.key !== key));
      if (cart.length === 1) setDiscountInput("");
      return;
    }
    setCart((previous) =>
      previous.map((line) => (line.key === key ? { ...line, qty } : line)),
    );
  }

  function removeLine(key) {
    if (saving) return;
    resetRequestId();
    setCart((previous) => previous.filter((line) => line.key !== key));
    if (cart.length === 1) setDiscountInput("");
  }

  function confirmCancel() {
    if (saving) return;
    resetRequestId();
    setCart([]);
    setAmountPaid("");
    setDiscountInput("");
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
          discountAmount,
          items: cartLines.map((line) => ({
            productId: line.product.id,
            unitMode: line.mode,
            qty: line.qty,
            ...(line.priceIsManual ? { unitPrice: line.unitPrice } : {}),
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
          id: item.productId + "-" + item.unit,
          name: item.productName,
          qty: item.qty,
          price: item.unitPrice,
          subtotal: item.subtotal,
          unit: item.unit,
        })),
        subtotal:
          sale.subtotalAmount ?? sale.totalAmount + (sale.discountAmount ?? 0),
        discount: sale.discountAmount ?? 0,
        total: sale.totalAmount,
        paymentMethod: sale.paymentMethod,
        paid: sale.amountPaid,
        change: sale.changeAmount,
      });
      setCart([]);
      setAmountPaid("");
      setDiscountInput("");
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
    setDiscountInput("");
    setPaymentMethod("cash");
    setCancelConfirm(false);
    setSearch("");
    setBarcode("");
  }

  async function handleConnectPrinter() {
    setPrinterMessage("");
    setPrinterState("connecting");
    try {
      await connectPrinter();
      setPrinterState("ready");
      setPrinterMessage("RPP02 siap dipakai.");
    } catch (error) {
      setPrinterState(isSerialSupported() ? "disconnected" : "unsupported");
      setPrinterMessage(error.message || "Gagal menghubungkan printer.");
    }
  }

  async function handlePrintReceipt() {
    if (!receiptData || printing) return;
    setPrinting(true);
    setPrinterMessage("");
    try {
      await printReceipt(receiptData);
      setPrinterState("ready");
      setPrinterMessage("Struk sudah dikirim ke RPP02.");
    } catch (error) {
      setPrinterState(isSerialSupported() ? "disconnected" : "unsupported");
      setPrinterMessage(error.message || "Gagal mencetak struk.");
    } finally {
      setPrinting(false);
    }
  }

  async function handlePrintTest() {
    if (printing) return;
    setPrinting(true);
    setPrinterMessage("");
    try {
      await printTestPage();
      setPrinterState("ready");
      setPrinterMessage("Tes cetak sudah dikirim ke RPP02.");
    } catch (error) {
      setPrinterState(isSerialSupported() ? "disconnected" : "unsupported");
      setPrinterMessage(error.message || "Tes cetak gagal.");
    } finally {
      setPrinting(false);
    }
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
                      {product.retailUnit ? (
                        <span className="kasir-price-stack">
                          <span>
                            {product.priceIsManual
                              ? "Harga manual"
                              : formatPrice(product.price)}{" "}
                            / {product.unit}
                          </span>
                          <span className="kasir-price-sub">
                            {product.retailPriceIsManual
                              ? "Harga manual"
                              : formatPrice(product.retailPrice ?? 0)}{" "}
                            / {product.retailUnit}
                          </span>
                        </span>
                      ) : product.priceIsManual ? (
                        "Harga manual / " + product.unit
                      ) : (
                        formatPrice(product.price)
                      )}
                    </span>
                    <span className="kasir-unit-actions">
                      <button
                        type="button"
                        className="kasir-add"
                        disabled={saving || isOut || isUnlinked}
                        onClick={() => addToCart(product, "utama")}
                      >
                        <iconify-icon
                          icon="lucide:plus"
                          aria-hidden="true"
                          style={{ fontSize: "14px" }}
                        ></iconify-icon>
                        {isUnlinked
                          ? "Belum"
                          : isOut
                            ? "Habis"
                            : product.retailUnit
                              ? product.unit
                              : "Tambah"}
                      </button>
                      {product.retailUnit ? (
                        <button
                          type="button"
                          className="kasir-add"
                          disabled={saving || isOut || isUnlinked}
                          onClick={() => addToCart(product, "eceran")}
                        >
                          <iconify-icon
                            icon="lucide:plus"
                            aria-hidden="true"
                            style={{ fontSize: "14px" }}
                          ></iconify-icon>
                          {product.retailUnit}
                        </button>
                      ) : null}
                    </span>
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

        <aside className="kasir-panel kasir-cart" id="kasir-cart">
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
                {cartLines.map((line) => {
                  const allowsFraction =
                    line.priceIsManual ||
                    line.mode === "eceran" ||
                    line.unit === "kg";
                  return (
                    <div className="kasir-cart-line" key={line.key}>
                      <div className="kasir-cart-copy">
                        <span className="kasir-cart-name">
                          {line.product.name} ({line.unit})
                        </span>
                        {line.priceIsManual ? (
                          <label className="kasir-cart-meta">
                            Harga / {line.unit} (Rp)
                            <input
                              className="kasir-input kasir-manual-price"
                              type="number"
                              min="1"
                              step="1"
                              value={line.unitPrice || ""}
                              disabled={saving}
                              onChange={(event) =>
                                setUnitPrice(line.key, event.target.value)
                              }
                              aria-label={"Harga " + line.product.name}
                            />
                          </label>
                        ) : (
                          <span className="kasir-cart-meta">
                            {formatPrice(line.unitPrice)} / {line.unit}
                          </span>
                        )}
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
                          onClick={() => setQty(line.key, line.qty - 1)}
                        >
                          <iconify-icon
                            icon="lucide:minus"
                            aria-hidden="true"
                            style={{ fontSize: "14px" }}
                          ></iconify-icon>
                        </button>
                        {allowsFraction ? (
                          <input
                            className="kasir-input kasir-qty-input"
                            type="number"
                            min="0.001"
                            step="0.01"
                            value={line.qty}
                            disabled={saving}
                            onChange={(event) =>
                              setQty(line.key, event.target.value)
                            }
                            aria-label={"Jumlah " + line.product.name}
                          />
                        ) : (
                          <span className="kasir-qty" aria-live="polite">
                            {line.qty}
                          </span>
                        )}
                        <button
                          type="button"
                          className="kasir-qty-button"
                          aria-label={"Tambah jumlah " + line.product.name}
                          disabled={saving || line.qty >= line.product.stock}
                          onClick={() => setQty(line.key, line.qty + 1)}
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
                          onClick={() => removeLine(line.key)}
                        >
                          <iconify-icon
                            icon="lucide:x"
                            aria-hidden="true"
                            style={{ fontSize: "14px" }}
                          ></iconify-icon>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="kasir-totals">
                <div className="kasir-total-row">
                  <span className="kasir-total-label">Subtotal</span>
                  <span className="kasir-total-value">
                    {formatPrice(subtotal)}
                  </span>
                </div>
                <div className="kasir-discount">
                  <label className="kasir-label" htmlFor="kasir-discount">
                    Diskon (Rp)
                  </label>
                  <input
                    id="kasir-discount"
                    className="kasir-input"
                    type="number"
                    inputMode="numeric"
                    min="0"
                    disabled={saving}
                    value={discountInput}
                    placeholder="0"
                    onChange={(event) => setDiscountInput(event.target.value)}
                  />
                  <p
                    className="kasir-discount-hint"
                    data-tone={discountValid ? "neutral" : "danger"}
                  >
                    {!discountValid
                      ? "Diskon harus lebih kecil dari subtotal."
                      : discountAmount > 0
                        ? "Diskon " +
                          formatPrice(discountAmount) +
                          " diterapkan."
                        : "Kosongkan bila tanpa diskon."}
                  </p>
                </div>
                {discountAmount > 0 ? (
                  <div className="kasir-total-row">
                    <span className="kasir-total-label">Diskon</span>
                    <span className="kasir-total-value kasir-total-discount">
                      -{formatPrice(discountAmount)}
                    </span>
                  </div>
                ) : null}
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
                <img
                  className="kasir-receipt-logo"
                  src="/logo-dewandra-grup.png"
                  alt=""
                  aria-hidden="true"
                />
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

            {receipt.discount > 0 ? (
              <div className="kasir-receipt-summary">
                <div className="kasir-receipt-pay-row">
                  <span>Subtotal</span>
                  <strong>{formatPrice(receipt.subtotal)}</strong>
                </div>
                <div className="kasir-receipt-pay-row">
                  <span>Diskon</span>
                  <strong>-{formatPrice(receipt.discount)}</strong>
                </div>
              </div>
            ) : null}

            <div className="kasir-receipt-total">
              <span className="kasir-receipt-total-label">Total</span>
              <span className="kasir-receipt-total-value">
                {formatPrice(receipt.total)}
              </span>
            </div>

            <div className="kasir-receipt-pay">
              <div className="kasir-receipt-pay-row">
                <span>Metode</span>
                <strong>{paymentMethodLabel(receipt.paymentMethod)}</strong>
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

            <div className="kasir-receipt-printer">
              <div className="kasir-receipt-printer-copy">
                <span className="kasir-receipt-printer-label">
                  Printer struk
                </span>
                <strong
                  className="kasir-receipt-printer-status"
                  data-state={printerState}
                >
                  {printerStatusLabel}
                </strong>
              </div>
              <div className="kasir-receipt-printer-actions">
                <button
                  type="button"
                  className="kasir-receipt-printer-button"
                  onClick={handleConnectPrinter}
                  disabled={
                    printing ||
                    printerState === "connecting" ||
                    printerState === "unsupported"
                  }
                >
                  {printerState === "ready" ? "Ganti printer" : "Hubungkan"}
                </button>
                <button
                  type="button"
                  className="kasir-receipt-printer-button"
                  onClick={handlePrintTest}
                  disabled={printing || printerState === "unsupported"}
                >
                  Tes cetak
                </button>
              </div>
            </div>
            {!isSerialSupported() ? (
              <p className="kasir-receipt-printer-hint">
                Cetak struk dari komputer kasir yang terhubung ke printer.
              </p>
            ) : null}
            {printerState === "disconnected" && !printerMessage ? (
              <p className="kasir-receipt-printer-hint">
                Pilih &quot;Standard Serial over Bluetooth link (COM5)&quot;
                saat browser meminta.
              </p>
            ) : null}
            {printerMessage ? (
              <p className="kasir-receipt-printer-message">{printerMessage}</p>
            ) : null}

            <div className="kasir-receipt-actions">
              <button
                type="button"
                className="kasir-receipt-print"
                onClick={handlePrintReceipt}
                disabled={printing}
              >
                <iconify-icon
                  icon="lucide:printer"
                  aria-hidden="true"
                  style={{ fontSize: "16px" }}
                ></iconify-icon>
                {printing ? "Mengirim..." : "Cetak struk"}
              </button>
              <button
                type="button"
                className="kasir-receipt-primary"
                onClick={() => receiptDialogRef.current?.close()}
              >
                Transaksi baru
              </button>
            </div>
            <button
              type="button"
              className="kasir-receipt-fallback"
              onClick={() => window.print()}
              disabled={printing}
            >
              Cetak lewat dialog Windows (butuh driver)
            </button>
          </div>
        ) : null}
      </dialog>
      <div className="kasir-mobile-bar">
        <button
          type="button"
          className="kasir-mobile-scan"
          onClick={() => setScannerOpen(true)}
        >
          <iconify-icon
            icon="lucide:camera"
            aria-hidden="true"
            style={{ fontSize: "18px" }}
          ></iconify-icon>
          Scan barang
        </button>
        <button
          type="button"
          className="kasir-mobile-cart"
          onClick={() =>
            document
              .getElementById("kasir-cart")
              ?.scrollIntoView({ behavior: "smooth" })
          }
        >
          <iconify-icon
            icon="lucide:shopping-cart"
            aria-hidden="true"
            style={{ fontSize: "18px" }}
          ></iconify-icon>
          {itemCount} item · {formatPrice(total)}
        </button>
      </div>
      <BarcodeScanner
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetect={handleScan}
        products={storeProducts}
        onRecognized={handleRecognizedProduct}
        lastAdded={recognition}
        onUndo={undoRecognition}
        keepOpenOnDetect
      />
      <ReceiptPrint data={receiptData} />
    </div>
  );
}
