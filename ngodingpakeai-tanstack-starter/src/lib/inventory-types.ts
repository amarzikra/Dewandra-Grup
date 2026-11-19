export type InventoryStockChangeItem = {
  productId: string;
  quantity: number;
};

export type InventoryStockChangeInput = {
  orderId: string;
  orderRef: string;
  note?: string;
  items: InventoryStockChangeItem[];
};

export type InventoryStockChangeItemResult = {
  productId: string;
  productName: string;
  unit: string;
  quantity: number;
  stockBefore: number;
  stockAfter: number;
};

export type InventoryStockChangeResult = {
  orderId: string;
  orderRef: string;
  action: "out" | "return_in";
  items: InventoryStockChangeItemResult[];
  replayed?: boolean;
};
