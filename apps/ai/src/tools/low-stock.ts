import { inventoryStocks } from "@sync-contract/generated/2026-12-01/api-synced-schema";
import { and, asc, inArray, isNull, lte } from "drizzle-orm";
import type { AiDb, ToolContext } from "./context";
import { scopedOutletIds } from "./scope";

export interface LowStockItem {
  lowStockThreshold: number;
  onHandQty: number;
  targetId: string;
  targetType: string;
}

/**
 * low_stock tool (task 4.4): stocks at/below threshold. Mirrors the
 * POS app's `isLowStock` semantics exactly (apps/pos-app/src/db/attention.ts):
 * soft-deleted rows excluded, equality included (`<=` — at-threshold
 * already needs reordering), threshold 0 is valid (alerts when empty).
 * Empty result is a valid answer — the owner may simply have no low stock.
 */
export async function lowStock(
  db: AiDb,
  ctx: ToolContext
): Promise<LowStockItem[]> {
  const outletIds = await scopedOutletIds(db, ctx);
  if (outletIds.length === 0) {
    return [];
  }
  const rows = await db
    .select({
      targetId: inventoryStocks.targetId,
      targetType: inventoryStocks.targetType,
      onHandQty: inventoryStocks.onHandQty,
      lowStockThreshold: inventoryStocks.lowStockThreshold,
    })
    .from(inventoryStocks)
    .where(
      and(
        inArray(inventoryStocks.outletId, outletIds),
        isNull(inventoryStocks.deletedAt),
        lte(inventoryStocks.onHandQty, inventoryStocks.lowStockThreshold)
      )
    )
    .orderBy(asc(inventoryStocks.onHandQty));
  return rows.map((r) => ({
    targetId: r.targetId,
    targetType: r.targetType,
    onHandQty: r.onHandQty,
    lowStockThreshold: r.lowStockThreshold,
  }));
}
