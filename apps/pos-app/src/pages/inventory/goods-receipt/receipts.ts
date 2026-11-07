import type { StockTargetType } from "~/db/inventory";
import { toBase, type UnitCode } from "~/lib/units";

// ── Item sync types & pure helpers ──

export interface SyncableItem {
  costPrice: number;
  qty: number;
  /** Which field was last edited — determines what stays fixed when qty changes */
  sourceField: "costPrice" | "subtotal";
  /** Stored total when user typed subtotal directly */
  subtotalValue: number;
  targetId: string;
  targetType: StockTargetType;
  /** Row's display unit (dropdown); qty/cost convert to base on save. */
  viewUnit?: UnitCode;
}

export const createBlankItem = (
  targetId: string,
  targetType: StockTargetType
): SyncableItem => ({
  costPrice: 0,
  sourceField: "costPrice",
  subtotalValue: 0,
  targetId,
  targetType,
  qty: 1,
});

/**
 * Convert one receipt line from the row's VIEW unit to BASE units
 * (g/ml/pcs): qty scales up, per-unit cost scales down — so the stored
 * line is always in the ingredient's base unit regardless of what the
 * user picked in the dropdown (or their ingredient's legacy unit).
 */
export const toBaseReceiptLine = (
  qty: number,
  costPrice: number,
  viewUnit: UnitCode | null
): { qty: number; unitCost: number } => {
  if (!viewUnit) {
    return { qty, unitCost: costPrice };
  }
  const factor = toBase(1, viewUnit);
  return { qty: qty * factor, unitCost: costPrice / factor };
};

/** Display value for subtotal field */
export const displaySubtotal = (it: SyncableItem): number =>
  it.sourceField === "subtotal" ? it.subtotalValue : it.qty * it.costPrice;

/** When user edits harga beli → costPrice becomes source of truth */
export const onCostPriceChange = (
  item: SyncableItem,
  value: number
): SyncableItem => ({
  ...item,
  costPrice: value,
  sourceField: "costPrice",
  subtotalValue: 0,
});

/** When user edits subtotal → subtotal becomes source of truth, costPrice derived */
export const onSubtotalChange = (
  item: SyncableItem,
  value: number
): SyncableItem => {
  if (item.qty === 0) {
    return item;
  }
  const costPrice = Math.round(value / item.qty);
  return { ...item, costPrice, sourceField: "subtotal", subtotalValue: value };
};

/** When qty changes — recalc costPrice if subtotal was the source */
export const onQtyChange = (
  item: SyncableItem,
  newQty: number
): SyncableItem => {
  if (item.sourceField === "subtotal" && newQty > 0) {
    const costPrice = Math.round(item.subtotalValue / newQty);
    return { ...item, qty: newQty, costPrice };
  }
  return { ...item, qty: newQty };
};
