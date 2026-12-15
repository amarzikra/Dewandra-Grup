import { formatPrice, paymentMethodLabel } from "@/features/sunlit/format";

export default function ReceiptPrint({ data }) {
  if (!data) return null;
  return (
    <div className="receipt-print" aria-hidden="true">
      <div className="receipt-print-head">
        <div className="receipt-print-brand">
          <img
            className="receipt-print-logo"
            src="/logo-dewandra-grup.png"
            alt=""
          />
          <strong>Dewandra Grup</strong>
        </div>
        <span>{data.title}</span>
      </div>
      <div className="receipt-print-store">{data.store}</div>
      <div className="receipt-print-rule" />
      <div className="receipt-print-row">
        <span>No. {data.invoice}</span>
        <span>{data.dateLabel}</span>
      </div>
      <div className="receipt-print-row">
        <span>
          {data.partyLabel}: {data.party}
        </span>
        <span>{paymentMethodLabel(data.paymentMethod)}</span>
      </div>
      <div className="receipt-print-rule" />
      {data.items.map((item, index) => (
        <div className="receipt-print-item" key={`${item.name}-${index}`}>
          <div className="receipt-print-item-name">{item.name}</div>
          <div className="receipt-print-row">
            <span>
              {item.qty} × {formatPrice(item.price)} / {item.unit}
            </span>
            <span>{formatPrice(item.subtotal)}</span>
          </div>
        </div>
      ))}
      <div className="receipt-print-rule" />
      {data.discount > 0 ? (
        <>
          <div className="receipt-print-row">
            <span>Subtotal</span>
            <span>
              {formatPrice(data.subtotal ?? data.total + data.discount)}
            </span>
          </div>
          <div className="receipt-print-row">
            <span>Diskon</span>
            <span>-{formatPrice(data.discount)}</span>
          </div>
        </>
      ) : null}
      <div className="receipt-print-row receipt-print-total">
        <strong>Total</strong>
        <strong>{formatPrice(data.total)}</strong>
      </div>
      {data.paid !== undefined ? (
        <>
          <div className="receipt-print-row">
            <span>Diterima</span>
            <span>{formatPrice(data.paid)}</span>
          </div>
          <div className="receipt-print-row">
            <span>Kembalian</span>
            <span>{formatPrice(data.change ?? 0)}</span>
          </div>
        </>
      ) : null}
      <div className="receipt-print-rule" />
      <p className="receipt-print-note">
        {data.note ?? "Terima kasih telah berbelanja di Dewandra Grup."}
      </p>
    </div>
  );
}
