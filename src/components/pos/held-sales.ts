import type { DiscountType } from "@/types";

/**
 * A basket set aside while another customer is served. Kept in this
 * browser's localStorage: one counter, one device, and a parked basket that
 * outlives a reload is all that's needed.
 */
export interface HeldSale {
  id: string;
  label: string;
  heldAt: string;
  lines: HeldLine[];
  discountType: DiscountType;
  discountValue: string;
  customerPhone?: string;
}

export interface HeldLine {
  variantId: number;
  name: string;
  dosageForm: string;
  unitId: number;
  unitName: string;
  qtyInBase: number;
  unitPrice: number;
  /** A price waiting on old stock: the first `oldStockLeft` base units go at `unitPrice`. */
  nextPrice?: { price: number; oldStockLeft: number };
  stockAtAdd: number;
  quantity: number;
  minimumPrice?: number | null;
  stockSource?: "old_stock" | "borrowed";
  sourceStoreName?: string;
}

/**
 * How a line is billed. With a waiting price the units that come out of the
 * old stock keep today's price and the rest get the new one — the same rule
 * the API applies at checkout.
 */
export function splitLine(line: Pick<HeldLine, "unitPrice" | "nextPrice" | "qtyInBase" | "quantity">) {
  if (!line.nextPrice) {
    const total = Math.ceil(Math.round(line.unitPrice * 100) * line.quantity / 100);
    return { oldUnits: line.quantity, newUnits: 0, total };
  }
  const oldUnits = Math.min(line.quantity, Math.floor(line.nextPrice.oldStockLeft / line.qtyInBase));
  const newUnits = line.quantity - oldUnits;
  const oldTotal = Math.ceil(Math.round(line.unitPrice * 100) * oldUnits / 100);
  const newTotal = Math.ceil(Math.round(line.nextPrice.price * 100) * newUnits / 100);
  return { oldUnits, newUnits, total: oldTotal + newTotal };
}

const KEY = "pharmacy.heldSales";

/** Stamps a parked basket with an id and the time it was set aside. */
export function newHeldSale(label: string, lines: HeldLine[], discountType: DiscountType, discountValue: string, customerPhone = ""): HeldSale {
  return { id: `${Date.now()}`, label, heldAt: new Date().toISOString(), lines, discountType, discountValue, customerPhone };
}

export function loadHeldSales(): HeldSale[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? (parsed as HeldSale[]) : [];
  } catch {
    return [];
  }
}

export function saveHeldSales(list: HeldSale[]): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Private mode or storage full — the hold simply doesn't survive a reload.
  }
}
