import {
  orderItems,
  orders,
} from "@sync-contract/generated/2026-11-25/api-synced-schema";
import { and, between, desc, eq, inArray, isNull, sql, sum } from "drizzle-orm";
import type { AiDb, Period, ToolContext } from "./context";
import { scopedOutletIds } from "./scope";

export interface TopProduct {
  productName: string;
  quantitySold: number;
  revenue: number;
}

/**
 * top_products tool (task 4.3): completed orders' items in the period,
 * grouped by product name (denormalized on order_items so historical
 * names stay stable after product renames). `limit` clamps 1..10.
 */
export async function topProducts(
  db: AiDb,
  ctx: ToolContext,
  period: Period,
  limit: number
): Promise<TopProduct[]> {
  const outletIds = await scopedOutletIds(db, ctx);
  if (outletIds.length === 0) {
    return [];
  }
  const safeLimit = Math.min(Math.max(Math.trunc(limit) || 5, 1), 10);
  const rows = await db
    .select({
      productName: orderItems.productName,
      quantitySold: sum(orderItems.quantity).as("qty"),
      revenue: sum(orderItems.subtotalMinorUnits).as("revenue"),
    })
    .from(orderItems)
    .innerJoin(orders, eq(orderItems.orderId, orders.id))
    .where(
      and(
        inArray(orderItems.outletId, outletIds),
        isNull(orderItems.deletedAt),
        isNull(orders.deletedAt),
        eq(orders.status, "completed"),
        between(orders.createdAt, period.from, period.to)
      )
    )
    .groupBy(orderItems.productName)
    .orderBy(desc(sql`qty`))
    .limit(safeLimit);
  return rows.map((r) => ({
    productName: r.productName,
    quantitySold: Number(r.quantitySold ?? 0),
    revenue: Number(r.revenue ?? 0),
  }));
}
