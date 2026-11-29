import {
  categories,
  orderItems,
  orders,
  products,
  walletTransactions,
} from "@sync-contract/generated/2026-11-29/api-synced-schema";
import { and, between, eq, inArray, isNull } from "drizzle-orm";
import type { AiDb, Period, ToolContext } from "./context";
import { scopedOutletIds } from "./scope";

/**
 * Reports tool family (port of apps/pos-app/src/lib/reports/laporan.ts
 * to the AI worker): server-side analytics over the business DB with
 * ctx-based outlet scoping (the app uses session scoping) and WIB
 * hour/weekday bucketing (the app relies on device-local time). All
 * values minor units; empty periods are valid data (design D5).
 *
 * Profit contract mirrors the laporan page's Laba Bersih card:
 *   laba kas = net sales − recorded cash-out expenses
 * (cash accounting — expenses land in the period they were recorded;
 * getManagedCost's recipe COGS is the deeper cross-check, separate tool).
 */

const WIB = 7 * 3_600_000;

/** Completed, non-deleted orders in the period, scoped to the outlet. */
async function completedOrders(db: AiDb, ctx: ToolContext, period: Period) {
  const outletIds = await scopedOutletIds(db, ctx);
  if (outletIds.length === 0) {
    return { outletIds, rows: [] as CompletedOrderRow[] };
  }
  const rows = await db
    .select({
      id: orders.id,
      totalMinorUnits: orders.totalMinorUnits,
      paymentMethod: orders.paymentMethod,
      createdAt: orders.createdAt,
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
  return { outletIds, rows };
}

interface CompletedOrderRow {
  readonly createdAt: string;
  readonly id: string;
  readonly paymentMethod: string;
  readonly totalMinorUnits: number;
}

/** Order items of the window's completed orders (by orderId — items of
 * cancelled orders never leak into sales figures; laporan.ts pattern). */
async function completedOrderItems(
  db: AiDb,
  ctx: ToolContext,
  period: Period
): Promise<ItemRow[]> {
  const { rows } = await completedOrders(db, ctx, period);
  if (rows.length === 0) {
    return [];
  }
  const ids = rows.map((o) => o.id);
  return db
    .select({
      orderId: orderItems.orderId,
      originalPriceMinorUnits: orderItems.originalPriceMinorUnits,
      productId: orderItems.productId,
      productName: orderItems.productName,
      quantity: orderItems.quantity,
      subtotalMinorUnits: orderItems.subtotalMinorUnits,
      unitPriceMinorUnits: orderItems.unitPriceMinorUnits,
    })
    .from(orderItems)
    .where(and(inArray(orderItems.orderId, ids), isNull(orderItems.deletedAt)));
}

interface ItemRow {
  readonly orderId: string;
  readonly originalPriceMinorUnits: number | null;
  readonly productId: string | null;
  readonly productName: string;
  readonly quantity: number;
  readonly subtotalMinorUnits: number;
  readonly unitPriceMinorUnits: number;
}

/** Gross (pre-discount) value of an item row. */
const itemGross = (r: ItemRow): number =>
  (r.originalPriceMinorUnits ?? r.unitPriceMinorUnits) * r.quantity;

export interface SalesSummaryDetailed {
  /** Net ÷ transactions (0 when none). */
  avgNetMinorUnits: number;
  discountsMinorUnits: number;
  /** Pre-discount item value. */
  grossMinorUnits: number;
  /** Gross minus discounts (item subtotals). */
  netMinorUnits: number;
  revenueByPaymentMethod: Record<string, number>;
  transactions: number;
}

/**
 * Moka-style sales summary: gross / discounts / net / transactions /
 * average. Discounts are derived (original vs paid unit price) — there
 * is no discount column on orders.
 */
export async function salesSummaryDetailed(
  db: AiDb,
  ctx: ToolContext,
  period: Period
): Promise<SalesSummaryDetailed> {
  const [{ rows: orderRows }, itemRows] = await Promise.all([
    completedOrders(db, ctx, period),
    completedOrderItems(db, ctx, period),
  ]);
  let gross = 0;
  let net = 0;
  for (const r of itemRows) {
    gross += itemGross(r);
    net += r.subtotalMinorUnits;
  }
  const revenueByPaymentMethod: Record<string, number> = {};
  for (const o of orderRows) {
    const method = o.paymentMethod ?? "draft";
    revenueByPaymentMethod[method] =
      (revenueByPaymentMethod[method] ?? 0) + o.totalMinorUnits;
  }
  const transactions = orderRows.length;
  return {
    grossMinorUnits: gross,
    discountsMinorUnits: gross - net,
    netMinorUnits: net,
    transactions,
    avgNetMinorUnits: transactions > 0 ? Math.round(net / transactions) : 0,
    revenueByPaymentMethod,
  };
}

export interface HourlyOmzetPoint {
  /** Hour of day 0–23, WIB business time. */
  hour: number;
  omzetMinorUnits: number;
}

/** Omzet per hour of day (peak-hour detection), WIB buckets. */
export async function hourlyOmzet(
  db: AiDb,
  ctx: ToolContext,
  period: Period
): Promise<HourlyOmzetPoint[]> {
  const { rows } = await completedOrders(db, ctx, period);
  const byHour = new Map<number, number>();
  for (const row of rows) {
    const local = new Date(Date.parse(row.createdAt) + WIB);
    const hour = local.getUTCHours();
    byHour.set(hour, (byHour.get(hour) ?? 0) + row.totalMinorUnits);
  }
  return Array.from({ length: 24 }, (_, hour) => ({
    hour,
    omzetMinorUnits: byHour.get(hour) ?? 0,
  }));
}

export interface DayOfWeekPoint {
  /** 0 = Monday … 6 = Sunday (WIB business days). */
  dow: number;
  omzetMinorUnits: number;
}

/** Omzet per weekday — quiet-day detection. */
export async function dayOfWeekOmzet(
  db: AiDb,
  ctx: ToolContext,
  period: Period
): Promise<DayOfWeekPoint[]> {
  const { rows } = await completedOrders(db, ctx, period);
  const byDow = new Map<number, number>();
  for (const row of rows) {
    const local = new Date(Date.parse(row.createdAt) + WIB);
    const dow = (local.getUTCDay() + 6) % 7; // JS 0=Sun → Mon=0
    byDow.set(dow, (byDow.get(dow) ?? 0) + row.totalMinorUnits);
  }
  return Array.from({ length: 7 }, (_, dow) => ({
    dow,
    omzetMinorUnits: byDow.get(dow) ?? 0,
  }));
}

export interface CategoryBreakdownRow {
  name: string;
  quantity: number;
  salesMinorUnits: number;
}

const NO_CATEGORY = "Tanpa kategori";

/** Product name → category name (deleted rows fall back to "Tanpa kategori"). */
async function productCategoryLookup(db: AiDb): Promise<Map<string, string>> {
  const productRows = await db
    .select({ id: products.id, categoryId: products.categoryId })
    .from(products)
    .where(isNull(products.deletedAt));
  const categoryRows = await db
    .select({ id: categories.id, name: categories.name })
    .from(categories)
    .where(isNull(categories.deletedAt));
  const nameById = new Map(categoryRows.map((c) => [c.id, c.name]));
  const out = new Map<string, string>();
  for (const p of productRows) {
    out.set(
      p.id,
      p.categoryId ? (nameById.get(p.categoryId) ?? NO_CATEGORY) : NO_CATEGORY
    );
  }
  return out;
}

/** Revenue + quantity per category, largest first. */
export async function categoryBreakdown(
  db: AiDb,
  ctx: ToolContext,
  period: Period
): Promise<CategoryBreakdownRow[]> {
  const [itemRows, productCategory] = await Promise.all([
    completedOrderItems(db, ctx, period),
    productCategoryLookup(db),
  ]);
  const byCategory = new Map<
    string,
    { name: string; quantity: number; salesMinorUnits: number }
  >();
  for (const r of itemRows) {
    const name = r.productId
      ? (productCategory.get(r.productId) ?? NO_CATEGORY)
      : NO_CATEGORY;
    const acc = byCategory.get(name) ?? {
      name,
      quantity: 0,
      salesMinorUnits: 0,
    };
    acc.quantity += r.quantity;
    acc.salesMinorUnits += r.subtotalMinorUnits;
    byCategory.set(name, acc);
  }
  return [...byCategory.values()].sort(
    (a, b) => b.salesMinorUnits - a.salesMinorUnits
  );
}

export interface CashExpenses {
  byCategory: Record<string, number>;
  /** Σ manual cash-out wallet movements in the period. */
  totalMinorUnits: number;
}

/**
 * Recorded cash-out (pengeluaran) in the period — the laporan page's
 * expense source. Sale deposits, capital injections, and transfers are
 * excluded by type filter.
 */
export async function cashExpenses(
  db: AiDb,
  ctx: ToolContext,
  period: Period
): Promise<CashExpenses> {
  const outletIds = await scopedOutletIds(db, ctx);
  if (outletIds.length === 0) {
    return { byCategory: {}, totalMinorUnits: 0 };
  }
  const rows = await db
    .select({
      amountMinorUnits: walletTransactions.amountMinorUnits,
      category: walletTransactions.category,
    })
    .from(walletTransactions)
    .where(
      and(
        inArray(walletTransactions.outletId, outletIds),
        isNull(walletTransactions.deletedAt),
        eq(walletTransactions.type, "cash_out"),
        between(walletTransactions.createdAt, period.from, period.to)
      )
    );
  let total = 0;
  const byCategory: Record<string, number> = {};
  for (const row of rows) {
    total += row.amountMinorUnits;
    const key = row.category ?? "lainnya";
    byCategory[key] = (byCategory[key] ?? 0) + row.amountMinorUnits;
  }
  return { byCategory, totalMinorUnits: total };
}

/** Top items table: gross / discounts / net / quantity per product. */
export interface TopItemRow {
  discountsMinorUnits: number;
  grossMinorUnits: number;
  netMinorUnits: number;
  productId: string | null;
  productName: string;
  quantity: number;
}

/** Per-product gross/discounts/net, sorted by net, top `limit`. */
export async function topItemsTable(
  db: AiDb,
  ctx: ToolContext,
  period: Period,
  limit = 20
): Promise<TopItemRow[]> {
  const itemRows = await completedOrderItems(db, ctx, period);
  const byProduct = new Map<string, TopItemRow & { key: string }>();
  for (const r of itemRows) {
    const key = r.productId ?? `name:${r.productName}`;
    const acc = byProduct.get(key) ?? {
      key,
      discountsMinorUnits: 0,
      grossMinorUnits: 0,
      netMinorUnits: 0,
      productId: r.productId,
      productName: r.productName,
      quantity: 0,
    };
    acc.quantity += r.quantity;
    acc.grossMinorUnits += itemGross(r);
    acc.netMinorUnits += r.subtotalMinorUnits;
    acc.discountsMinorUnits += itemGross(r) - r.subtotalMinorUnits;
    byProduct.set(key, acc);
  }
  return [...byProduct.values()]
    .sort((a, b) => b.netMinorUnits - a.netMinorUnits)
    .slice(0, limit);
}
