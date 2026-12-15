export type RiwayatItem = {
  name: string;
  qty: number;
  price: number;
  subtotal: number;
  unit: string;
};

export type RiwayatStockMove = {
  product: string;
  change: number;
  after: number;
  note: string;
};

export type RiwayatTransaction = {
  id: string;
  invoice: string;
  type: "sale" | "purchase";
  storeId: string;
  store: string;
  party: string;
  date: string;
  dateLabel: string;
  paymentMethod: string;
  status: "paid" | "cancelled" | "received";
  discount: number;
  total: number;
  items: RiwayatItem[];
  stockMoves: RiwayatStockMove[];
};

export type RiwayatStore = {
  id: string;
  name: string;
};

export type RiwayatData = {
  stores: RiwayatStore[];
  transactions: RiwayatTransaction[];
  checkedAt: string;
};

export type RiwayatFilters = {
  type: string;
  storeId: string;
  period: string;
};

const DATE_FORMAT = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  day: "numeric",
  month: "short",
  year: "numeric",
});

const TIME_FORMAT = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function formatDateLabel(date: Date) {
  return `${DATE_FORMAT.format(date)} · ${TIME_FORMAT.format(date)}`;
}

export function periodRange(period: string, now: Date) {
  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDate();
  if (period === "month") {
    return {
      start: new Date(year, month, 1),
      end: new Date(year, month + 1, 1),
    };
  }
  const days = period === "7" ? 7 : 30;
  return {
    start: new Date(year, month, day - (days - 1)),
    end: new Date(year, month, day + 1),
  };
}

export function filterRiwayat(
  transactions: RiwayatTransaction[],
  filters: RiwayatFilters,
  now = new Date(),
) {
  const { start, end } = periodRange(filters.period, now);
  return transactions.filter((transaction) => {
    if (filters.type !== "all" && transaction.type !== filters.type)
      return false;
    if (filters.storeId !== "all" && transaction.storeId !== filters.storeId)
      return false;
    const date = new Date(transaction.date);
    return date >= start && date < end;
  });
}
