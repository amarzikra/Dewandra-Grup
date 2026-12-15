import { RECEIPT_LOGO } from "./receipt-logo.js";

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

export const RECEIPT_WIDTH = 48;

function command(...values) {
  return Uint8Array.from(values);
}

export function toAscii(value) {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u00d7/g, "x")
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/\u00a0/g, " ")
    .replace(/\r\n?/g, "\n")
    .replace(/[^\x20-\x7e\n]/g, "?");
}

export function formatMoney(value) {
  const amount = Number(value);
  return (
    "Rp " +
    Math.round(Number.isFinite(amount) ? amount : 0).toLocaleString("id-ID")
  );
}

export function wrapText(value, width = RECEIPT_WIDTH) {
  const text = toAscii(value);
  const lines = [];
  for (const rawLine of text.split("\n")) {
    const words = rawLine.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (candidate.length <= width) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      if (word.length <= width) {
        line = word;
        continue;
      }
      let rest = word;
      while (rest.length > width) {
        lines.push(rest.slice(0, width));
        rest = rest.slice(width);
      }
      line = rest;
    }
    if (line) lines.push(line);
  }
  return lines.length > 0 ? lines : [""];
}

export function twoColumnLines(left, right, width = RECEIPT_WIDTH) {
  const leftText = toAscii(left);
  const rightText = toAscii(right);
  if (leftText.length + rightText.length + 1 <= width) {
    return [
      leftText +
        " ".repeat(width - leftText.length - rightText.length) +
        rightText,
    ];
  }
  const lines = wrapText(leftText, width);
  for (const line of wrapText(rightText, width)) {
    lines.push(" ".repeat(Math.max(0, width - line.length)) + line);
  }
  return lines;
}

function textBytes(value) {
  return Uint8Array.from(toAscii(value), (char) => char.charCodeAt(0) & 0x7f);
}

function logoImageCommand() {
  const data = Uint8Array.from(atob(RECEIPT_LOGO.data), (char) =>
    char.charCodeAt(0),
  );
  const width = RECEIPT_LOGO.width;
  return command(
    ESC,
    0x2a,
    33,
    width & 0xff,
    (width >> 8) & 0xff,
    ...data,
  );
}

function joinChunks(chunks) {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

export function buildReceiptEscPos(data) {
  const chunks = [];
  const push = (...parts) => chunks.push(...parts);
  const line = (value = "") => push(textBytes(value), command(LF));

  push(command(ESC, 0x40));
  push(command(ESC, 0x74, 0x00));
  push(command(ESC, 0x61, 0x00));
  push(command(ESC, 0x45, 0x01));
  push(command(GS, 0x21, 0x11));
  push(logoImageCommand());
  push(command(0x20));
  line("DEWANDRA GRUP");
  push(command(GS, 0x21, 0x00));
  line(toAscii(data.title || "Struk Penjualan"));
  push(command(ESC, 0x45, 0x00));
  line(toAscii(data.store || ""));
  push(command(ESC, 0x61, 0x00));
  line("-".repeat(RECEIPT_WIDTH));

  for (const itemLine of twoColumnLines(
    `No. ${data.invoice || "-"}`,
    data.dateLabel || "-",
  )) {
    line(itemLine);
  }
  for (const itemLine of twoColumnLines(
    `${data.partyLabel || "Kasir"}: ${data.party || "-"}`,
    data.paymentLabel || "",
  )) {
    line(itemLine);
  }
  line("-".repeat(RECEIPT_WIDTH));

  for (const item of data.items || []) {
    for (const nameLine of wrapText(item.name || "-")) line(nameLine);
    const unit = item.unit ? ` / ${item.unit}` : "";
    for (const itemLine of twoColumnLines(
      `  ${item.qty} x ${formatMoney(item.price)}${unit}`,
      formatMoney(item.subtotal),
    )) {
      line(itemLine);
    }
  }

  line("-".repeat(RECEIPT_WIDTH));
  if (Number(data.discount) > 0) {
    for (const subtotalLine of twoColumnLines(
      "Subtotal",
      formatMoney(data.subtotal ?? Number(data.total) + Number(data.discount)),
    )) {
      line(subtotalLine);
    }
    for (const discountLine of twoColumnLines(
      "Diskon",
      "-" + formatMoney(data.discount),
    )) {
      line(discountLine);
    }
  }
  push(command(ESC, 0x45, 0x01));
  for (const totalLine of twoColumnLines("Total", formatMoney(data.total))) {
    line(totalLine);
  }
  push(command(ESC, 0x45, 0x00));
  if (data.paid !== undefined && data.paid !== null) {
    for (const paidLine of twoColumnLines("Diterima", formatMoney(data.paid))) {
      line(paidLine);
    }
    for (const changeLine of twoColumnLines(
      "Kembalian",
      formatMoney(data.change ?? 0),
    )) {
      line(changeLine);
    }
  }
  line("-".repeat(RECEIPT_WIDTH));

  push(command(ESC, 0x61, 0x01));
  for (const noteLine of wrapText(
    data.note ?? "Terima kasih telah berbelanja di Dewandra Grup.",
    RECEIPT_WIDTH - 2,
  )) {
    line(noteLine);
  }
  push(command(ESC, 0x61, 0x00));

  push(command(ESC, 0x64, 0x04));
  push(command(GS, 0x56, 0x42, 0x03));
  return joinChunks(chunks);
}

export function buildTestEscPos() {
  const chunks = [];
  const push = (...parts) => chunks.push(...parts);
  const line = (value = "") => push(textBytes(value), command(LF));

  push(command(ESC, 0x40));
  push(command(ESC, 0x74, 0x00));
  push(command(ESC, 0x61, 0x00));
  push(command(ESC, 0x45, 0x01));
  push(command(GS, 0x21, 0x11));
  push(logoImageCommand());
  push(command(0x20));
  line("DEWANDRA GRUP");
  push(command(GS, 0x21, 0x00));
  push(command(ESC, 0x45, 0x00));
  line("TES CETAK RPP02");
  line(
    new Date().toLocaleString("id-ID", {
      dateStyle: "medium",
      timeStyle: "short",
    }),
  );
  line("Printer siap dipakai.");
  push(command(ESC, 0x61, 0x00));
  push(command(ESC, 0x64, 0x04));
  push(command(GS, 0x56, 0x42, 0x03));
  return joinChunks(chunks);
}
