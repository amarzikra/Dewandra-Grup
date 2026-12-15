import { useEffect, useRef, useState } from "react";
import { decodeEmbeddingIndex } from "@/features/sunlit/vision/codec.js";
import {
  captureFrame,
  embedImage,
  loadEmbedder,
} from "@/features/sunlit/vision/embedder.js";
import { evaluateMatches, rankProducts } from "@/features/sunlit/vision/matcher.js";
import { SAMPLE_INTERVAL_MS } from "@/features/sunlit/vision/config.js";
import { createRecognitionTracker } from "@/features/sunlit/vision/tracker.js";

const FORMATS = [
  "code_128",
  "code_39",
  "ean_13",
  "ean_8",
  "upc_a",
  "upc_e",
  "itf",
  "qr_code",
  "data_matrix",
];

export default function BarcodeScanner({
  open,
  onClose,
  onDetect,
  products = [],
  onRecognized,
  lastAdded = null,
  onUndo,
  keepOpenOnDetect = false,
}) {
  const dialogRef = useRef(null);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const frameRef = useRef(0);
  const timerRef = useRef(0);
  const pauseRef = useRef(0);
  const detectedRef = useRef(false);
  const visionReadyRef = useRef(false);
  const indexRef = useRef([]);
  const productsRef = useRef(products);
  const trackerRef = useRef(createRecognitionTracker());
  const candidatesRef = useRef([]);
  const onCloseRef = useRef(onClose);
  const onDetectRef = useRef(onDetect);
  const onRecognizedRef = useRef(onRecognized);
  const [message, setMessage] = useState("");
  const [engine, setEngine] = useState("");
  const [result, setResult] = useState(null);
  const [preview, setPreview] = useState(null);
  const [candidates, setCandidates] = useState([]);
  const [unknown, setUnknown] = useState(false);

  const productMode = typeof onRecognized === "function";
  productsRef.current = products;
  candidatesRef.current = candidates;

  useEffect(() => {
    onCloseRef.current = onClose;
    onDetectRef.current = onDetect;
    onRecognizedRef.current = onRecognized;
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    detectedRef.current = false;
    visionReadyRef.current = false;
    indexRef.current = [];
    trackerRef.current = createRecognitionTracker();
    setResult(null);
    setPreview(null);
    setCandidates([]);
    setUnknown(false);
    setMessage("Menyiapkan kamera...");
    let cancelled = false;
    let zxingControls = null;
    let detecting = false;

    if (productMode) {
      (async () => {
        try {
          const [response] = await Promise.all([
            fetch("/api/recognition/embeddings"),
            loadEmbedder(),
          ]);
          const payload = await response.json().catch(() => null);
          if (!response.ok)
            throw new Error(payload?.error?.message || "Indeks tidak tersedia.");
          if (cancelled) return;
          const allowed = new Set(productsRef.current.map((item) => item.id));
          indexRef.current = decodeEmbeddingIndex(payload.data).filter((item) =>
            allowed.has(item.productId),
          );
          visionReadyRef.current = true;
          setMessage("Arahkan kamera ke barcode atau barang.");
        } catch {
          if (!cancelled)
            setMessage(
              "Pengenalan gambar tidak tersedia. Barcode dan input manual tetap bisa dipakai.",
            );
        }
      })();
    }

    function handleCode(rawValue) {
      if (detectedRef.current || !rawValue) return;
      detectedRef.current = true;
      trackerRef.current.noteAdded(`barcode:${rawValue}`, performance.now());
      onDetectRef.current(rawValue);
      setResult({ name: String(rawValue), status: "barcode" });
      setCandidates([]);
      navigator.vibrate?.(40);
      if (!keepOpenOnDetect) {
        onCloseRef.current();
      } else {
        pauseRef.current = window.setTimeout(() => {
          detectedRef.current = false;
          setResult(null);
        }, 1400);
      }
    }

    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setMessage(
            "Pemindai kamera tidak tersedia di browser ini. Ketik SKU atau barcode di kolom barcode kasir.",
          );
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        const Detector =
          typeof window === "undefined" ? null : window.BarcodeDetector;
        if (Detector) {
          const supported = Detector.getSupportedFormats
            ? await Detector.getSupportedFormats()
            : FORMATS;
          const formats = supported.filter((format) => FORMATS.includes(format));
          const detector = new Detector({
            formats: formats.length > 0 ? formats : FORMATS,
          });
          setEngine("BarcodeDetector");
          setMessage("Arahkan kamera ke barcode atau barang.");
          const tick = async () => {
            if (cancelled || detectedRef.current || detecting) return;
            detecting = true;
            try {
              const codes = await detector.detect(video);
              if (codes.length > 0) handleCode(codes[0].rawValue);
            } catch {
              if (!cancelled)
                setMessage("Pemindaian terganggu. Arahkan kembali kamera.");
            } finally {
              detecting = false;
            }
            frameRef.current = requestAnimationFrame(tick);
          };
          frameRef.current = requestAnimationFrame(tick);
        } else {
          try {
            const { BrowserMultiFormatReader } = await import("@zxing/browser");
            if (cancelled) return;
            const reader = new BrowserMultiFormatReader();
            zxingControls = await reader.decodeFromVideoElement(
              video,
              (code) => {
                if (code) handleCode(code.getText());
              },
            );
            setEngine("ZXing");
            setMessage("Arahkan kamera ke barcode atau barang.");
          } catch {
            if (!cancelled) setMessage("Pemindai barcode tidak dapat dimulai.");
          }
        }
      } catch {
        if (!cancelled)
          setMessage(
            "Kamera tidak dapat dibuka. Ketik SKU atau barcode di kolom barcode kasir.",
          );
      }
    }

    start();

    if (productMode) {
      timerRef.current = window.setInterval(() => {
        if (
          cancelled ||
          !visionReadyRef.current ||
          detectedRef.current ||
          candidatesRef.current.length > 0
        )
          return;
        const video = videoRef.current;
        if (!video || video.readyState < 2) return;
        const frame = captureFrame(video, canvasRef.current);
        if (!frame) return;
        try {
          const matches = rankProducts(embedImage(frame), indexRef.current);
          const decision = evaluateMatches(matches);
          const actions = trackerRef.current.update(decision, performance.now());
          const productById = new Map(
            productsRef.current.map((item) => [item.id, item]),
          );
          const top = decision.candidates[0];
          if (top)
            setPreview({
              name: productById.get(top.productId)?.name ?? "Barang",
              score: top.score,
            });
          if (actions.add) {
            const product = productById.get(decision.productId);
            if (product) {
              setResult({ name: product.name, status: "added", score: decision.score });
              onRecognizedRef.current(product.id);
              navigator.vibrate?.(40);
            }
            setPreview(null);
            setUnknown(false);
          } else if (actions.candidates) {
            setCandidates(
              decision.candidates
                .map((match) => ({
                  product: productById.get(match.productId),
                  score: match.score,
                }))
                .filter((candidate) => candidate.product),
            );
            setUnknown(false);
          } else if (actions.unknown) {
            setUnknown(true);
            setPreview(null);
          }
        } catch {
          if (!cancelled) setMessage("Gagal memproses gambar. Dekatkan kembali kamera.");
        }
      }, SAMPLE_INTERVAL_MS);
    }

    return () => {
      cancelled = true;
      cancelAnimationFrame(frameRef.current);
      window.clearInterval(timerRef.current);
      window.clearTimeout(pauseRef.current);
      zxingControls?.stop?.();
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [open, productMode, keepOpenOnDetect]);

  function chooseCandidate(product, score) {
    if (!product) return;
    trackerRef.current.noteAdded(product.id, performance.now());
    onRecognizedRef.current(product.id);
    setCandidates([]);
    setResult({ name: product.name, status: "added", score });
    navigator.vibrate?.(40);
  }

  function handleUndo() {
    onUndo?.();
    setResult(null);
  }

  return (
    <dialog
      ref={dialogRef}
      className="kasir-receipt-dialog kasir-scan-dialog"
      aria-labelledby="kasir-scanner-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <div className="kasir-receipt-inner">
        <div className="kasir-receipt-top">
          <div>
            <h2 className="kasir-receipt-title" id="kasir-scanner-title">
              Pindai barang
            </h2>
            <p className="kasir-receipt-sub">{message}</p>
          </div>
          <button
            type="button"
            className="kasir-receipt-close"
            aria-label="Tutup pemindai"
            onClick={onClose}
          >
            <iconify-icon
              icon="lucide:x"
              aria-hidden="true"
              style={{ fontSize: "18px" }}
            ></iconify-icon>
          </button>
        </div>
        <div className="kasir-scan-stage">
          <video
            ref={videoRef}
            className="kasir-scanner-video"
            playsInline
            muted
            autoPlay
          ></video>
          <span className="kasir-scan-guide" aria-hidden="true"></span>
          <canvas ref={canvasRef} hidden></canvas>
        </div>
        {result ? (
          <div className="kasir-scan-result" role="status">
            <iconify-icon icon="lucide:check" aria-hidden="true"></iconify-icon>
            <div>
              <span className="kasir-scan-result-label">
                {result.status === "barcode" ? "Barcode terbaca" : "Masuk keranjang"}
              </span>
              <strong>{result.name}</strong>
            </div>
            {result.status === "added" && lastAdded && onUndo ? (
              <button type="button" className="kasir-scan-undo" onClick={handleUndo}>
                Urungkan
              </button>
            ) : null}
          </div>
        ) : null}
        {candidates.length > 0 ? (
          <div className="kasir-scan-candidates">
            <div className="kasir-scan-candidates-head">
              <p className="kasir-scan-candidates-title">
                Pilih barang yang benar
              </p>
              <button
                type="button"
                className="kasir-scan-undo"
                onClick={() => setCandidates([])}
              >
                Tutup daftar
              </button>
            </div>
            {candidates.map((candidate) => (
              <button
                type="button"
                className="kasir-scan-candidate"
                key={candidate.product.id}
                onClick={() => chooseCandidate(candidate.product, candidate.score)}
              >
                {candidate.product.imageUrl ? (
                  <img src={candidate.product.imageUrl} alt="" loading="lazy" />
                ) : (
                  <iconify-icon icon="lucide:package" aria-hidden="true"></iconify-icon>
                )}
                <span className="kasir-scan-candidate-copy">
                  <strong>{candidate.product.name}</strong>
                  <span>{(candidate.score * 100).toFixed(1)}% cocok</span>
                </span>
                <iconify-icon icon="lucide:plus" aria-hidden="true"></iconify-icon>
              </button>
            ))}
          </div>
        ) : null}
        {preview && !result ? (
          <p className="kasir-scan-preview" aria-live="polite">
            {preview.name} · {(preview.score * 100).toFixed(1)}%
          </p>
        ) : null}
        {unknown ? (
          <p className="kasir-scan-unknown">
            Barang belum dikenali. Dekatkan kemasan atau cari manual.
          </p>
        ) : null}
        <p className="kasir-scanner-note">
          Kamera hanya dipakai saat dialog ini terbuka. Jika tidak tersedia,
          ketik SKU atau barcode di kolom barcode kasir.
        </p>
        {engine ? (
          <p className="kasir-scan-engine">Pemindai: {engine}</p>
        ) : null}
        <div className="kasir-receipt-actions">
          <button type="button" className="kasir-receipt-primary" onClick={onClose}>
            Tutup
          </button>
        </div>
      </div>
    </dialog>
  );
}
