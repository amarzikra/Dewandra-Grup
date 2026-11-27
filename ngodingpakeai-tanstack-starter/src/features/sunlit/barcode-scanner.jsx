import { useEffect, useRef, useState } from "react";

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

export default function BarcodeScanner({ open, onClose, onDetect }) {
  const dialogRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const frameRef = useRef(0);
  const detectedRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const onDetectRef = useRef(onDetect);
  const [message, setMessage] = useState("");

  useEffect(() => {
    onCloseRef.current = onClose;
    onDetectRef.current = onDetect;
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    detectedRef.current = false;
    setMessage("Menyiapkan kamera...");
    let cancelled = false;
    const Detector =
      typeof window === "undefined" ? null : window.BarcodeDetector;

    if (!Detector || !navigator.mediaDevices?.getUserMedia) {
      setMessage(
        "Pemindai kamera tidak tersedia di browser ini. Ketik kode barang secara manual.",
      );
      return;
    }

    async function start() {
      try {
        const supported = Detector.getSupportedFormats
          ? await Detector.getSupportedFormats()
          : FORMATS;
        const formats = supported.filter((format) => FORMATS.includes(format));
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
        const detector = new Detector({
          formats: formats.length > 0 ? formats : FORMATS,
        });
        setMessage("Arahkan kamera ke barcode barang.");
        const tick = async () => {
          if (cancelled || detectedRef.current) return;
          try {
            const codes = await detector.detect(video);
            if (codes.length > 0 && !detectedRef.current) {
              detectedRef.current = true;
              onDetectRef.current(codes[0].rawValue);
              onCloseRef.current();
              return;
            }
          } catch {
            setMessage(
              "Pemindaian terganggu. Arahkan kembali kamera ke barcode.",
            );
          }
          frameRef.current = requestAnimationFrame(tick);
        };
        frameRef.current = requestAnimationFrame(tick);
      } catch {
        if (!cancelled)
          setMessage(
            "Kamera tidak dapat dibuka. Ketik kode barang secara manual.",
          );
      }
    }

    start();
    return () => {
      cancelled = true;
      cancelAnimationFrame(frameRef.current);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="kasir-receipt-dialog"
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
              Pindai barcode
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
        <video
          ref={videoRef}
          className="kasir-scanner-video"
          playsInline
          muted
          autoPlay
        ></video>
        <p className="kasir-scanner-note">
          Kamera hanya dipakai saat dialog ini terbuka. Jika tidak tersedia,
          ketik SKU atau barcode di kolom barcode kasir.
        </p>
        <div className="kasir-receipt-actions">
          <button
            type="button"
            className="kasir-receipt-primary"
            onClick={onClose}
          >
            Tutup
          </button>
        </div>
      </div>
    </dialog>
  );
}
