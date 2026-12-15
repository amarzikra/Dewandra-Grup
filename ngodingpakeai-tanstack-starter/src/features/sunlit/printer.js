import { buildReceiptEscPos, buildTestEscPos } from "./escpos.js";

const BAUD_RATE = 9600;
let printerPort = null;

export function isSerialSupported() {
  return (
    typeof navigator !== "undefined" &&
    Boolean(navigator.serial) &&
    typeof navigator.serial.requestPort === "function"
  );
}

export function isPrinterReady() {
  return Boolean(printerPort && printerPort.readable);
}

async function openPort(port) {
  if (port.readable) return;
  try {
    await port.open({
      baudRate: BAUD_RATE,
      dataBits: 8,
      stopBits: 1,
      parity: "none",
      flowControl: "none",
    });
  } catch {
    throw new Error(
      "Printer RPP02 belum siap. Nyalakan printer, pastikan Bluetooth tersambung, lalu coba lagi.",
    );
  }
}

export async function restorePrinter() {
  if (!isSerialSupported()) return null;
  const ports = await navigator.serial.getPorts();
  if (ports.length === 0) return null;
  const port = ports[0];
  await openPort(port);
  printerPort = port;
  return port;
}

export async function connectPrinter() {
  if (!isSerialSupported()) {
    throw new Error(
      "Cetak langsung hanya didukung di Chrome atau Edge terbaru.",
    );
  }
  if (isPrinterReady()) return printerPort;

  let port;
  try {
    port = await navigator.serial.requestPort();
  } catch (error) {
    if (error?.name === "NotFoundError" || error?.name === "AbortError") {
      throw new Error("Pemilihan printer dibatalkan.");
    }
    throw new Error(
      "Tidak bisa membuka pilihan printer. Pastikan memakai Chrome atau Edge terbaru.",
    );
  }
  await openPort(port);
  printerPort = port;
  return port;
}

async function writeBytes(bytes) {
  const port = isPrinterReady() ? printerPort : await connectPrinter();
  const writer = port.writable.getWriter();
  let failure = null;
  try {
    await writer.write(bytes);
  } catch (error) {
    failure = error;
  } finally {
    writer.releaseLock();
  }
  if (failure) {
    printerPort = null;
    try {
      await port.close();
    } catch {
      // The port may already be closed by the operating system.
    }
    throw new Error(
      "Gagal mengirim struk ke RPP02. Periksa koneksi Bluetooth lalu coba lagi.",
    );
  }
}

export async function printReceipt(data) {
  await writeBytes(buildReceiptEscPos(data));
}

export async function printTestPage() {
  await writeBytes(buildTestEscPos());
}
