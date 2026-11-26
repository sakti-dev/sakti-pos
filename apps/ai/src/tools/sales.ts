import { orders } from "@sync-contract/generated/2026-11-26/api-synced-schema";
import { and, between, eq, inArray, isNull } from "drizzle-orm";
import type { AiDb, Period, ToolContext } from "./context";
import { scopedOutletIds } from "./scope";

export interface SalesSummary {
  orderCount: number;
  revenueByPaymentMethod: Record<string, number>;
  serviceChargeTotal: number;
  taxTotal: number;
}

/**
 * sales_summary tool (task 4.2): completed orders in the period, revenue
 * grouped by payment method, tax + service totals. All values in minor
 * units — only the synthesis layer converts to Rupiah strings. Empty
 * periods are valid answers (empty-result-is-data, design D5).
 */
export async function salesSummary(
  db: AiDb,
  ctx: ToolContext,
  period: Period
): Promise<SalesSummary> {
  const outletIds = await scopedOutletIds(db, ctx);
  if (outletIds.length === 0) {
    return {
      orderCount: 0,
      revenueByPaymentMethod: {},
      taxTotal: 0,
      serviceChargeTotal: 0,
    };
  }
  const rows = await db
    .select({
      paymentMethod: orders.paymentMethod,
      totalMinorUnits: orders.totalMinorUnits,
      taxMinorUnits: orders.taxMinorUnits,
      serviceChargeMinorUnits: orders.serviceChargeMinorUnits,
    })
    .from(orders)
    .where(
      and(
        inArray(orders.outletId, outletIds),
        isNull(orders.deletedAt),
        eq(orders.status, "completed"),
        between(orders.createdAt, period.from, period.to)
      )
    );
  const summary: SalesSummary = {
    orderCount: rows.length,
    revenueByPaymentMethod: {},
    taxTotal: 0,
    serviceChargeTotal: 0,
  };
  for (const row of rows) {
    const method = row.paymentMethod ?? "draft";
    summary.revenueByPaymentMethod[method] =
      (summary.revenueByPaymentMethod[method] ?? 0) +
      row.totalMinorUnits;
    summary.taxTotal += row.taxMinorUnits;
    summary.serviceChargeTotal += row.serviceChargeMinorUnits;
  }
  return summary;
}
