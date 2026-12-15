import { useEffect, useRef, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { storeLogos } from "@/config/dewandra";
import BarcodeScanner from "@/features/sunlit/barcode-scanner.jsx";
import { formatPrice } from "@/features/sunlit/format";

const EMPTY_FORM = {
  name: "",
  storeId: "",
  sku: "",
  barcode: "",
  unit: "pcs",
  sellPrice: "",
  buyPrice: "0",
  stockCurrent: "0",
  stockMin: "0",
  description: "",
  priceIsManual: false,
};

function errorsFor(form) {
  const errors = {};
  if (!form.name.trim()) errors.name = "Nama barang wajib diisi.";
  if (!form.storeId) errors.storeId = "Pilih toko.";
  if (!form.sku.trim()) errors.sku = "SKU wajib diisi.";
  if (!form.unit.trim()) errors.unit = "Satuan wajib diisi.";
  if (!form.priceIsManual && Number(form.sellPrice) <= 0)
    errors.sellPrice = "Harga jual harus lebih dari nol.";
  if (Number(form.buyPrice) < 0) errors.buyPrice = "Harga beli tidak valid.";
  if (Number(form.stockCurrent) < 0) errors.stockCurrent = "Stok tidak valid.";
  if (Number(form.stockMin) < 0) errors.stockMin = "Stok minimum tidak valid.";
  return errors;
}

export default function Page({ data }) {
  const router = useRouter();
  const stores = data.stores;
  const products = data.products;
  const [search, setSearch] = useState("");
  const [storeFilter, setStoreFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [form, setForm] = useState({
    ...EMPTY_FORM,
    storeId: stores[0]?.id ?? "",
  });
  const [editingId, setEditingId] = useState(null);
  const [imageUrl, setImageUrl] = useState("");
  const [imageFile, setImageFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [errors, setErrors] = useState({});
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const dialogRef = useRef(null);
  const fileRef = useRef(null);

  const normalizedSearch = search.trim().toLowerCase();
  const filtered = products.filter((product) => {
    if (storeFilter !== "all" && product.storeId !== storeFilter) return false;
    if (statusFilter === "active" && !product.isActive) return false;
    if (statusFilter === "inactive" && product.isActive) return false;
    if (!normalizedSearch) return true;
    return [product.name, product.sku, product.barcode ?? ""]
      .join(" ")
      .toLowerCase()
      .includes(normalizedSearch);
  });

  useEffect(() => {
    return () => {
      if (preview.startsWith("blob:")) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  function openDialog() {
    if (!dialogRef.current?.open) dialogRef.current?.showModal();
  }

  function closeDialog() {
    dialogRef.current?.close();
  }

  function openAdd() {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, storeId: stores[0]?.id ?? "" });
    setImageUrl("");
    setImageFile(null);
    setPreview("");
    setErrors({});
    setNotice("");
    openDialog();
  }

  function openEdit(product) {
    setEditingId(product.id);
    setForm({
      name: product.name,
      storeId: product.storeId,
      sku: product.sku,
      barcode: product.barcode ?? "",
      unit: product.unit,
      sellPrice: String(product.sellPrice),
      buyPrice: String(product.buyPrice),
      stockCurrent: String(product.stockCurrent),
      stockMin: String(product.stockMin),
      description: product.description,
      priceIsManual: Boolean(product.priceIsManual),
    });
    setImageUrl(product.imageUrl ?? "");
    setImageFile(null);
    setPreview(product.imageUrl ?? "");
    setErrors({});
    setNotice("");
    openDialog();
  }

  function update(field, value) {
    setForm((previous) => ({ ...previous, [field]: value }));
    if (errors[field]) {
      setErrors((previous) => {
        const next = { ...previous };
        delete next[field];
        return next;
      });
    }
  }

  function pickImage(event) {
    const file = event.target.files?.[0] ?? null;
    setImageFile(file);
    if (preview.startsWith("blob:")) URL.revokeObjectURL(preview);
    setPreview(file ? URL.createObjectURL(file) : imageUrl);
  }

  async function uploadImage() {
    if (!imageFile) return imageUrl || "";
    const body = new FormData();
    body.append("file", imageFile);
    const response = await fetch("/api/admin/products/image", {
      method: "POST",
      body,
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok)
      throw new Error(payload?.error?.message || "Foto gagal diunggah.");
    return payload.data.url;
  }

  async function save(event) {
    event.preventDefault();
    const nextErrors = errorsFor(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    setNotice("");
    try {
      const url = await uploadImage();
      const body = {
        storeId: form.storeId,
        name: form.name.trim(),
        sku: form.sku.trim(),
        barcode: form.barcode.trim(),
        unit: form.unit.trim(),
        sellPrice: Number(form.sellPrice),
        buyPrice: Number(form.buyPrice),
        stockCurrent: Number(form.stockCurrent),
        stockMin: Number(form.stockMin),
        description: form.description.trim(),
        imageUrl: url,
        priceIsManual: form.priceIsManual,
      };
      const response = await fetch(
        editingId ? `/api/admin/products/${editingId}` : "/api/admin/products",
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      const payload = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(payload?.error?.message || "Barang gagal disimpan.");
      setNotice(editingId ? "Barang diperbarui." : "Barang ditambahkan.");
      closeDialog();
      await router.invalidate();
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Barang gagal disimpan.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(product) {
    setSaving(true);
    setNotice("");
    try {
      const response = await fetch(`/api/admin/products/${product.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !product.isActive }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(payload?.error?.message || "Status gagal diubah.");
      setNotice(
        product.isActive
          ? `${product.name} dinonaktifkan.`
          : `${product.name} diaktifkan.`,
      );
      await router.invalidate();
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Status gagal diubah.",
      );
    } finally {
      setSaving(false);
    }
  }

  const activeCount = products.filter((product) => product.isActive).length;
  const photoCount = products.filter((product) => product.imageUrl).length;

  return (
    <div className="stok-root">
      <header className="stok-header">
        <div className="stok-header-copy">
          <p className="stok-kicker">Etalase</p>
          <h1 className="stok-title">Kelola produk.</h1>
          <p className="stok-lede">
            Isi nama barang, harga, dan foto untuk setiap toko. Perubahan
            langsung tampil di katalog publik.
          </p>
        </div>
        <div className="stok-header-actions">
          <span className="stok-chip">
            <iconify-icon
              icon="lucide:package"
              aria-hidden="true"
              style={{ fontSize: "14px" }}
            ></iconify-icon>
            {products.length} barang
          </span>
          <button type="button" className="stok-primary" onClick={openAdd}>
            <iconify-icon
              icon="lucide:plus"
              aria-hidden="true"
              style={{ fontSize: "18px" }}
            ></iconify-icon>
            Tambah barang
          </button>
        </div>
      </header>

      {notice ? (
        <p className="integration-banner" role="status">
          {notice}
        </p>
      ) : null}

      <section className="stok-summary" aria-label="Ringkasan produk">
        <div className="stok-summary-grid">
          <div>
            <p className="stok-metric-label">Total barang</p>
            <p className="stok-metric-value">{products.length}</p>
            <p className="stok-metric-sub">Semua toko</p>
          </div>
          <div>
            <p className="stok-metric-label">Aktif</p>
            <p className="stok-metric-value">{activeCount}</p>
            <p className="stok-metric-sub">Tampil di katalog</p>
          </div>
          <div>
            <p className="stok-metric-label">Bergambar</p>
            <p className="stok-metric-value">{photoCount}</p>
            <p className="stok-metric-sub">Sisanya memakai placeholder</p>
          </div>
          <div>
            <p className="stok-metric-label">Toko</p>
            <p className="stok-metric-value">{stores.length}</p>
            <p className="stok-metric-sub">Etalase tersedia</p>
          </div>
        </div>
      </section>

      <section className="stok-card">
        <div className="stok-panel-head">
          <div>
            <h2 className="stok-panel-title">Daftar barang</h2>
            <p className="stok-panel-sub">
              Ubah harga, foto, atau status barang.
            </p>
          </div>
          <span className="stok-count">{filtered.length} barang</span>
        </div>
        <div className="integration-toolbar">
          <div className="stok-field stok-field-search">
            <label className="stok-label" htmlFor="produk-search">
              Cari barang
            </label>
            <input
              id="produk-search"
              className="stok-input stok-input-search"
              type="search"
              value={search}
              placeholder="Nama, SKU, atau barcode"
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <div className="stok-field">
            <label className="stok-label" htmlFor="produk-store">
              Toko
            </label>
            <select
              id="produk-store"
              className="stok-select"
              value={storeFilter}
              onChange={(event) => setStoreFilter(event.target.value)}
            >
              <option value="all">Semua toko</option>
              {stores.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </select>
          </div>
          <div className="stok-field">
            <label className="stok-label" htmlFor="produk-status">
              Status
            </label>
            <select
              id="produk-status"
              className="stok-select"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="all">Semua</option>
              <option value="active">Aktif</option>
              <option value="inactive">Nonaktif</option>
            </select>
          </div>
        </div>

        <div className="stok-table-scroll">
          <table className="stok-table">
            <caption className="stok-sr-only">Daftar barang per toko</caption>
            <thead>
              <tr>
                <th scope="col">Foto</th>
                <th scope="col">Barang</th>
                <th scope="col">Toko</th>
                <th scope="col">Harga jual</th>
                <th scope="col">Status</th>
                <th scope="col">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((product) => (
                <tr key={product.id}>
                  <td>
                    {product.imageUrl ? (
                      <img
                        className="produk-thumb"
                        src={product.imageUrl}
                        alt=""
                        loading="lazy"
                      />
                    ) : (
                      <span className="produk-thumb-empty" aria-hidden="true">
                        <iconify-icon
                          icon="lucide:image"
                          style={{ fontSize: "18px" }}
                        ></iconify-icon>
                      </span>
                    )}
                  </td>
                  <td>
                    <span className="stok-product-name">{product.name}</span>
                    <span className="stok-product-meta">
                      {" "}
                      {product.sku} · {product.unit}
                    </span>
                  </td>
                  <td>
                    <span className="store-cell">
                      <img
                        className="store-cell-logo"
                        src={storeLogos[product.storeSlug]}
                        alt=""
                        loading="lazy"
                      />
                      {product.storeName}
                    </span>
                  </td>
                  <td>
                    {product.priceIsManual
                      ? "Harga manual / " + product.unit
                      : formatPrice(product.sellPrice)}
                  </td>
                  <td>
                    <span
                      className="stok-status"
                      data-tone={product.isActive ? "positive" : "muted"}
                    >
                      {product.isActive ? "Aktif" : "Nonaktif"}
                    </span>
                  </td>
                  <td>
                    <div className="integration-actions">
                      <button
                        type="button"
                        className="stok-adjust"
                        disabled={saving}
                        onClick={() => openEdit(product)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="integration-remove"
                        disabled={saving}
                        onClick={() => toggleActive(product)}
                      >
                        {product.isActive ? "Nonaktifkan" : "Aktifkan"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <dialog
        ref={dialogRef}
        className="pengguna-dialog"
        aria-labelledby="produk-dialog-title"
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        <div className="pengguna-dialog-inner">
          <div className="pengguna-dialog-top">
            <div>
              <h2 className="pengguna-dialog-title" id="produk-dialog-title">
                {editingId ? "Edit barang" : "Tambah barang"}
              </h2>
              <p className="pengguna-dialog-sub">
                Isi data barang dan foto jika tersedia.
              </p>
            </div>
            <button
              type="button"
              className="pengguna-dialog-close"
              aria-label="Tutup form"
              onClick={closeDialog}
            >
              <iconify-icon
                icon="lucide:x"
                aria-hidden="true"
                style={{ fontSize: "18px" }}
              ></iconify-icon>
            </button>
          </div>

          <form className="pengguna-form" onSubmit={save} noValidate>
            <div className="pengguna-form-row">
              <div className="pengguna-form-field">
                <label className="pengguna-form-label" htmlFor="produk-name">
                  Nama barang
                </label>
                <input
                  id="produk-name"
                  className="pengguna-form-input"
                  value={form.name}
                  onChange={(event) => update("name", event.target.value)}
                  aria-invalid={Boolean(errors.name)}
                />
                {errors.name ? (
                  <p className="pengguna-form-error">{errors.name}</p>
                ) : null}
              </div>
              <div className="pengguna-form-field">
                <label
                  className="pengguna-form-label"
                  htmlFor="produk-store-form"
                >
                  Toko
                </label>
                <select
                  id="produk-store-form"
                  className="pengguna-form-select"
                  value={form.storeId}
                  onChange={(event) => update("storeId", event.target.value)}
                >
                  {stores.map((store) => (
                    <option key={store.id} value={store.id}>
                      {store.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pengguna-form-row">
              <div className="pengguna-form-field">
                <label className="pengguna-form-label" htmlFor="produk-sku">
                  SKU
                </label>
                <input
                  id="produk-sku"
                  className="pengguna-form-input"
                  value={form.sku}
                  onChange={(event) => update("sku", event.target.value)}
                  aria-invalid={Boolean(errors.sku)}
                />
                {errors.sku ? (
                  <p className="pengguna-form-error">{errors.sku}</p>
                ) : null}
              </div>
              <div className="pengguna-form-field">
                <label className="pengguna-form-label" htmlFor="produk-barcode">
                  Barcode (opsional)
                </label>
                <div className="produk-barcode-field">
                  <input
                    id="produk-barcode"
                    className="pengguna-form-input"
                    value={form.barcode}
                    onChange={(event) => update("barcode", event.target.value)}
                  />
                  <button
                    type="button"
                    className="stok-adjust"
                    aria-label="Pindai barcode"
                    onClick={() => setScanOpen(true)}
                  >
                    <iconify-icon
                      icon="lucide:camera"
                      aria-hidden="true"
                      style={{ fontSize: "16px" }}
                    ></iconify-icon>
                    Pindai
                  </button>
                </div>
              </div>
            </div>

            <div className="pengguna-form-row">
              <label className="produk-manual-check">
                <input
                  type="checkbox"
                  checked={form.priceIsManual}
                  onChange={(event) =>
                    update("priceIsManual", event.target.checked)
                  }
                />
                Harga diisi manual saat transaksi (mis. barang perkilo)
              </label>
            </div>

            <div className="pengguna-form-row">
              <div className="pengguna-form-field">
                <label className="pengguna-form-label" htmlFor="produk-unit">
                  Satuan
                </label>
                <input
                  id="produk-unit"
                  className="pengguna-form-input"
                  value={form.unit}
                  onChange={(event) => update("unit", event.target.value)}
                />
              </div>
              <div className="pengguna-form-field">
                <label className="pengguna-form-label" htmlFor="produk-price">
                  Harga jual
                </label>
                <input
                  id="produk-price"
                  className="pengguna-form-input"
                  type="number"
                  min="0"
                  step="1000"
                  value={form.priceIsManual ? "0" : form.sellPrice}
                  disabled={form.priceIsManual}
                  onChange={(event) => update("sellPrice", event.target.value)}
                  aria-invalid={Boolean(errors.sellPrice)}
                />
                {errors.sellPrice ? (
                  <p className="pengguna-form-error">{errors.sellPrice}</p>
                ) : null}
              </div>
            </div>

            <div className="pengguna-form-row">
              <div className="pengguna-form-field">
                <label className="pengguna-form-label" htmlFor="produk-buy">
                  Harga beli
                </label>
                <input
                  id="produk-buy"
                  className="pengguna-form-input"
                  type="number"
                  min="0"
                  step="1000"
                  value={form.buyPrice}
                  onChange={(event) => update("buyPrice", event.target.value)}
                />
              </div>
              <div className="pengguna-form-field">
                <label className="pengguna-form-label" htmlFor="produk-stock">
                  Stok saat ini
                </label>
                <input
                  id="produk-stock"
                  className="pengguna-form-input"
                  type="number"
                  min="0"
                  value={form.stockCurrent}
                  onChange={(event) =>
                    update("stockCurrent", event.target.value)
                  }
                />
              </div>
            </div>

            <div className="pengguna-form-row">
              <div className="pengguna-form-field">
                <label className="pengguna-form-label" htmlFor="produk-min">
                  Stok minimum
                </label>
                <input
                  id="produk-min"
                  className="pengguna-form-input"
                  type="number"
                  min="0"
                  value={form.stockMin}
                  onChange={(event) => update("stockMin", event.target.value)}
                />
              </div>
              <div className="pengguna-form-field">
                <label className="pengguna-form-label" htmlFor="produk-desc">
                  Deskripsi
                </label>
                <input
                  id="produk-desc"
                  className="pengguna-form-input"
                  value={form.description}
                  onChange={(event) =>
                    update("description", event.target.value)
                  }
                />
              </div>
            </div>

            <div className="pengguna-form-field">
              <label className="pengguna-form-label" htmlFor="produk-image">
                Foto barang
              </label>
              <input
                ref={fileRef}
                id="produk-image"
                className="produk-upload"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={pickImage}
              />
              {preview ? (
                <img
                  className="produk-preview"
                  src={preview}
                  alt="Pratinjau foto barang"
                />
              ) : null}
              <p className="pengguna-dialog-note">
                JPEG, PNG, atau WEBP maksimal 3 MB. Kosongkan jika tidak ingin
                mengganti foto.
              </p>
            </div>

            <p className="pengguna-form-status" role="status">
              {Object.keys(errors).length > 0
                ? `Periksa ${Object.keys(errors).length} kolom.`
                : ""}
            </p>
            <div className="pengguna-dialog-actions">
              <button
                type="submit"
                className="pengguna-dialog-primary"
                disabled={saving}
              >
                {saving ? "Menyimpan..." : "Simpan barang"}
              </button>
              <button
                type="button"
                className="pengguna-dialog-secondary"
                onClick={closeDialog}
              >
                Batal
              </button>
            </div>
          </form>
        </div>
      </dialog>
      <BarcodeScanner
        open={scanOpen}
        onClose={() => setScanOpen(false)}
        onDetect={(value) => update("barcode", value.trim())}
      />
    </div>
  );
}
