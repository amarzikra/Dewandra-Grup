import { useEffect, useRef, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { storeLogos } from "@/config/dewandra";
import {
  captureFrame,
  embedImage,
  fileToCanvas,
  loadEmbedder,
} from "@/features/sunlit/vision/embedder.js";
import { decodeEmbeddingIndex } from "@/features/sunlit/vision/codec.js";
import {
  evaluateMatches,
  rankProducts,
} from "@/features/sunlit/vision/matcher.js";

const MAX_SAMPLES = 5;

function useCamera(videoRef, enabled) {
  const [error, setError] = useState("");
  const streamRef = useRef(null);

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    const video = videoRef.current;
    navigator.mediaDevices
      ?.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      })
      .then(async (stream) => {
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
      })
      .catch(() => {
        if (!cancelled) setError("Kamera tidak tersedia. Gunakan unggahan foto.");
      });
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (video) video.srcObject = null;
    };
  }, [enabled, videoRef]);

  return [error, () => setError("")];
}

function TestDialog({ product, products, onClose }) {
  const router = useRouter();
  const dialogRef = useRef(null);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [result, setResult] = useState(null);
  const [message, setMessage] = useState("Menyiapkan pengenalan...");
  const [cameraError] = useCamera(videoRef, true);

  useEffect(() => {
    if (!dialogRef.current?.open) dialogRef.current?.showModal();
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function prepare() {
      try {
        const [response] = await Promise.all([fetch("/api/recognition/embeddings"), loadEmbedder()]);
        const payload = await response.json().catch(() => null);
        if (!response.ok)
          throw new Error(payload?.error?.message || "Indeks tidak tersedia.");
        const index = decodeEmbeddingIndex(payload.data);
        if (cancelled) return;
        const names = new Map(products.map((item) => [item.id, item.name]));
        setReady(true);
        setMessage("Arahkan kamera ke produk untuk menguji.");
        const timer = setInterval(() => {
          const video = videoRef.current;
          if (!video || video.readyState < 2) return;
          const frame = captureFrame(video, canvasRef.current);
          if (!frame) return;
          try {
            const matches = rankProducts(embedImage(frame), index);
            const decision = evaluateMatches(matches);
            setResult({
              ...decision,
              candidates: decision.candidates.map((match) => ({
                ...match,
                name: names.get(match.productId) ?? "Barang",
              })),
              name: names.get(decision.productId) ?? "Barang",
            });
          } catch {
            setMessage("Gagal memproses gambar. Dekatkan kembali kamera.");
          }
        }, 400);
        return () => clearInterval(timer);
      } catch (error) {
        if (!cancelled) setMessage(error.message || "Model gagal dimuat.");
      }
      return undefined;
    }
    const cleanup = prepare();
    return () => {
      cancelled = true;
      cleanup.then?.((fn) => fn?.());
    };
  }, [products]);

  return (
    <dialog
      ref={dialogRef}
      className="pengguna-dialog kalibrasi-dialog"
      aria-labelledby="kalibrasi-test-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <div className="pengguna-dialog-inner">
        <div className="pengguna-dialog-top">
          <div>
            <h2 className="pengguna-dialog-title" id="kalibrasi-test-title">
              Mode uji kamera
            </h2>
            <p className="pengguna-dialog-sub">
              {product.name} · tidak menambah barang ke keranjang
            </p>
          </div>
          <button
            type="button"
            className="pengguna-dialog-close"
            aria-label="Tutup pengujian"
            onClick={() => dialogRef.current?.close()}
          >
            <iconify-icon icon="lucide:x" aria-hidden="true"></iconify-icon>
          </button>
        </div>
        <div className="kalibrasi-camera-wrap">
          <video
            ref={videoRef}
            className="kalibrasi-camera"
            playsInline
            muted
            autoPlay
          ></video>
          <span className="kalibrasi-camera-guide" aria-hidden="true"></span>
          <canvas ref={canvasRef} hidden></canvas>
        </div>
        <p className="kalibrasi-hint" role="status">
          {cameraError || message}
        </p>
        {result ? (
          <div className="kalibrasi-test-result">
            <div className="kalibrasi-test-head">
              <span>Terdeteksi</span>
              <strong>{result.name}</strong>
              <span className="kalibrasi-score">
                {(result.score * 100).toFixed(1)}%
              </span>
            </div>
            <ul className="kalibrasi-test-list">
              {result.candidates.slice(0, 3).map((candidate) => (
                <li key={candidate.productId}>
                  <span>{candidate.name}</span>
                  <span>{(candidate.score * 100).toFixed(1)}%</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {!ready ? null : (
          <p className="kalibrasi-hint">
            Putar produk sedikit untuk melihat perubahan skor. Tutup setelah selesai.
          </p>
        )}
        <div className="pengguna-dialog-actions">
          <button
            type="button"
            className="stok-primary"
            onClick={() => dialogRef.current?.close()}
          >
            Selesai
          </button>
          <button type="button" className="stok-adjust" onClick={onClose}>
            Kembali ke daftar
          </button>
          <button
            type="button"
            className="stok-adjust"
            onClick={() => router.invalidate()}
          >
            Muat ulang data
          </button>
        </div>
      </div>
    </dialog>
  );
}

export default function Page({ data }) {
  const router = useRouter();
  const stores = data?.stores ?? [];
  const products = data?.products ?? [];
  const [search, setSearch] = useState("");
  const [storeFilter, setStoreFilter] = useState("all");
  const [notice, setNotice] = useState("");
  const [activeProduct, setActiveProduct] = useState(null);
  const [testProduct, setTestProduct] = useState(null);
  const [samples, setSamples] = useState([]);
  const [previews, setPreviews] = useState([]);
  const [modelState, setModelState] = useState("idle");
  const [saving, setSaving] = useState(false);
  const dialogRef = useRef(null);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const fileRef = useRef(null);
  const [cameraError, clearCameraError] = useCamera(
    videoRef,
    Boolean(activeProduct),
  );

  useEffect(() => {
    if (!activeProduct) return undefined;
    if (!dialogRef.current?.open) dialogRef.current?.showModal();
    let cancelled = false;
    loadEmbedder()
      .then(() => {
        if (!cancelled) setModelState("ready");
      })
      .catch(() => {
        if (!cancelled) setModelState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [activeProduct]);

  const normalizedSearch = search.trim().toLowerCase();
  const filtered = products.filter((product) => {
    if (storeFilter !== "all" && product.storeId !== storeFilter) return false;
    if (!normalizedSearch) return true;
    return [product.name, product.sku]
      .join(" ")
      .toLowerCase()
      .includes(normalizedSearch);
  });
  const calibratedCount = products.filter(
    (product) => product.embeddingCount > 0,
  ).length;

  function closeDialog() {
    dialogRef.current?.close();
  }

  function handleDialogClose() {
    setActiveProduct(null);
    setSamples([]);
    setPreviews([]);
    setSaving(false);
  }

  function openProduct(product) {
    setNotice("");
    clearCameraError();
    setModelState("loading");
    setSamples([]);
    setPreviews([]);
    setActiveProduct(product);
  }

  function captureSample() {
    const video = videoRef.current;
    if (!video || modelState !== "ready") return;
    if (samples.length >= MAX_SAMPLES) return;
    const frame = captureFrame(video, canvasRef.current);
    if (!frame) return;
    try {
      const vector = embedImage(frame);
      setSamples((previous) => [...previous, vector]);
      setPreviews((previous) => [...previous, frame.toDataURL("image/jpeg", 0.6)]);
    } catch (error) {
      setNotice(error.message || "Gagal mengambil ciri gambar.");
    }
  }

  async function pickFiles(event) {
    const files = Array.from(event.target.files ?? []).slice(
      0,
      MAX_SAMPLES - samples.length,
    );
    event.target.value = "";
    if (files.length === 0) return;
    setModelState("loading");
    try {
      await loadEmbedder();
      setModelState("ready");
      const vectors = [];
      const images = [];
      for (const file of files) {
        const canvas = await fileToCanvas(file);
        vectors.push(embedImage(canvas));
        images.push(canvas.toDataURL("image/jpeg", 0.6));
      }
      setSamples((previous) => [...previous, ...vectors].slice(0, MAX_SAMPLES));
      setPreviews((previous) => [...previous, ...images].slice(0, MAX_SAMPLES));
    } catch (error) {
      setModelState("error");
      setNotice(error.message || "Foto gagal diproses.");
    }
  }

  async function saveSamples() {
    if (!activeProduct || samples.length === 0 || saving) return;
    setSaving(true);
    setNotice("");
    try {
      const response = await fetch(
        `/api/admin/products/${activeProduct.id}/embeddings`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ vectors: samples.map((vector) => Array.from(vector)) }),
        },
      );
      const payload = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(payload?.error?.message || "Kalibrasi gagal disimpan.");
      setNotice(
        `Kalibrasi ${activeProduct.name} tersimpan (${payload.data.count} foto).`,
      );
      closeDialog();
      await router.invalidate();
    } catch (error) {
      setNotice(error.message || "Kalibrasi gagal disimpan.");
    } finally {
      setSaving(false);
    }
  }

  async function removeSamples() {
    if (!activeProduct || saving) return;
    setSaving(true);
    setNotice("");
    try {
      const response = await fetch(
        `/api/admin/products/${activeProduct.id}/embeddings`,
        { method: "DELETE" },
      );
      const payload = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(payload?.error?.message || "Kalibrasi gagal dihapus.");
      setNotice(`Kalibrasi ${activeProduct.name} dihapus.`);
      closeDialog();
      await router.invalidate();
    } catch (error) {
      setNotice(error.message || "Kalibrasi gagal dihapus.");
    } finally {
      setSaving(false);
    }
  }

  function startTest() {
    if (!activeProduct) return;
    const product = activeProduct;
    closeDialog();
    setTestProduct(product);
  }

  return (
    <div className="stok-root">
      <header className="stok-header">
        <div className="stok-header-copy">
          <p className="stok-kicker">Pengenalan barang</p>
          <h1 className="stok-title">Kalibrasi kamera.</h1>
          <p className="stok-lede">
            Ambil 1–3 foto nyata per barang agar kamera kasir mengenalinya.
            Foto diubah menjadi ciri di perangkat; gambar tidak dikirim ke server.
          </p>
        </div>
        <div className="stok-header-actions">
          <span className="stok-chip">
            <iconify-icon icon="lucide:camera" aria-hidden="true"></iconify-icon>
            {calibratedCount}/{products.length} terkalibrasi
          </span>
        </div>
      </header>

      {notice ? (
        <p className="integration-banner" role="status">
          {notice}
        </p>
      ) : null}

      <section className="stok-card">
        <div className="stok-panel-head">
          <div>
            <h2 className="stok-panel-title">Barang paling sering dijual</h2>
            <p className="stok-panel-sub">
              Diurutkan dari penjualan 30 hari terakhir. Kalibrasi yang paling
              sering dipakai lebih dulu.
            </p>
          </div>
        </div>
        <div className="integration-toolbar">
          <div className="stok-field stok-field-search">
            <label className="stok-label" htmlFor="kalibrasi-search">
              Cari barang
            </label>
            <input
              id="kalibrasi-search"
              className="stok-input stok-input-search"
              type="search"
              value={search}
              placeholder="Nama atau SKU"
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <div className="stok-field">
            <label className="stok-label" htmlFor="kalibrasi-store">
              Toko
            </label>
            <select
              id="kalibrasi-store"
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
        </div>
        <div className="kalibrasi-list">
          {filtered.map((product) => (
            <div className="kalibrasi-row" key={product.id}>
              <div className="kalibrasi-row-head">
                {product.imageUrl ? (
                  <img
                    className="produk-thumb"
                    src={product.imageUrl}
                    alt=""
                    loading="lazy"
                  />
                ) : (
                  <span className="produk-thumb-empty" aria-hidden="true">
                    <iconify-icon icon="lucide:image"></iconify-icon>
                  </span>
                )}
                <div className="kalibrasi-row-copy">
                  <span className="stok-product-name">{product.name}</span>
                  <span className="stok-product-meta">
                    <img
                      className="store-cell-logo"
                      src={storeLogos[product.storeSlug]}
                      alt=""
                      loading="lazy"
                    />
                    {product.storeName} · {product.sku} · {product.sold30d} terjual
                  </span>
                </div>
              </div>
              <div className="kalibrasi-row-actions">
                <span
                  className="stok-status"
                  data-tone={product.embeddingCount > 0 ? "positive" : "muted"}
                >
                  {product.embeddingCount > 0
                    ? `${product.embeddingCount} foto ciri`
                    : "Belum dikalibrasi"}
                </span>
                <button
                  type="button"
                  className="stok-adjust"
                  onClick={() => openProduct(product)}
                >
                  {product.embeddingCount > 0 ? "Ubah" : "Kalibrasi"}
                </button>
              </div>
            </div>
          ))}
          {filtered.length === 0 ? (
            <p className="kasir-empty-text">Barang tidak ditemukan.</p>
          ) : null}
        </div>
      </section>

      <dialog
        ref={dialogRef}
        className="pengguna-dialog kalibrasi-dialog"
        aria-labelledby="kalibrasi-dialog-title"
        onClose={handleDialogClose}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        {activeProduct ? (
          <div className="pengguna-dialog-inner">
            <div className="pengguna-dialog-top">
              <div>
                <h2 className="pengguna-dialog-title" id="kalibrasi-dialog-title">
                  Kalibrasi {activeProduct.name}
                </h2>
                <p className="pengguna-dialog-sub">
                  {activeProduct.storeName} · {samples.length}/{MAX_SAMPLES} contoh
                </p>
              </div>
              <button
                type="button"
                className="pengguna-dialog-close"
                aria-label="Tutup kalibrasi"
                onClick={closeDialog}
              >
                <iconify-icon icon="lucide:x" aria-hidden="true"></iconify-icon>
              </button>
            </div>

            <div className="kalibrasi-camera-wrap">
              <video
                ref={videoRef}
                className="kalibrasi-camera"
                playsInline
                muted
                autoPlay
              ></video>
              <span className="kalibrasi-camera-guide" aria-hidden="true"></span>
              <canvas ref={canvasRef} hidden></canvas>
            </div>
            <p className="kalibrasi-hint" role="status">
              {cameraError ||
                (modelState === "loading"
                  ? "Menyiapkan model pengenal..."
                  : modelState === "error"
                    ? "Model gagal dimuat. Periksa koneksi lalu coba lagi."
                    : modelState === "ready"
                      ? "Arahkan kamera ke depan barang, lalu ambil gambar dari beberapa sudut."
                      : "")}
            </p>

            {previews.length > 0 ? (
              <div className="kalibrasi-previews">
                {previews.map((preview, index) => (
                  <img
                    key={`${preview.slice(0, 24)}-${index}`}
                    className="kalibrasi-preview"
                    src={preview}
                    alt={`Contoh ${index + 1}`}
                  />
                ))}
              </div>
            ) : null}

            <div className="kalibrasi-actions">
              <button
                type="button"
                className="stok-primary"
                disabled={modelState !== "ready" || samples.length >= MAX_SAMPLES}
                onClick={captureSample}
              >
                <iconify-icon icon="lucide:camera" aria-hidden="true"></iconify-icon>
                Ambil gambar
              </button>
              <button
                type="button"
                className="stok-adjust"
                onClick={() => fileRef.current?.click()}
              >
                Unggah foto
              </button>
              <input
                ref={fileRef}
                className="kalibrasi-file"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={pickFiles}
              />
              <button
                type="button"
                className="stok-adjust"
                disabled={modelState === "loading"}
                onClick={() => {
                  setModelState("loading");
                  loadEmbedder()
                    .then(() => setModelState("ready"))
                    .catch(() => setModelState("error"));
                }}
              >
                Muat ulang model
              </button>
            </div>

            <div className="pengguna-dialog-actions">
              <button
                type="button"
                className="stok-primary"
                disabled={samples.length === 0 || saving}
                onClick={saveSamples}
              >
                {saving ? "Menyimpan..." : "Simpan ciri"}
              </button>
              <button
                type="button"
                className="stok-adjust"
                disabled={saving}
                onClick={startTest}
              >
                Uji kamera
              </button>
              {activeProduct.embeddingCount > 0 ? (
                <button
                  type="button"
                  className="integration-remove"
                  disabled={saving}
                  onClick={removeSamples}
                >
                  Hapus kalibrasi
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </dialog>

      {testProduct ? (
        <TestDialog
          product={testProduct}
          products={products}
          onClose={() => setTestProduct(null)}
        />
      ) : null}
    </div>
  );
}
