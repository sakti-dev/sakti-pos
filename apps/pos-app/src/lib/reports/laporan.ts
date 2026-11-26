import { and, eq, gte, inArray, isNull, lt } from "drizzle-orm";
import { db, TABLE } from "~/db";
import { currentOutletId } from "~/lib/auth/session";
import { createLogger } from "~/lib/utils";

const log = createLogger({ domain: "REPORT", module: "laporan" });

/** Half-open period window: from inclusive, to exclusive. */
export interface PeriodRange {
  readonly from: string;
  readonly to: string;
}

export interface SalesSummary {
  /** Net sales ÷ transactions (0 when there are none). */
  readonly avgNetMinorUnits: number;
  readonly byMethod: Record<string, number>;
  readonly discountsMinorUnits: number;
  /** Pre-discount item value. */
  readonly grossMinorUnits: number;
  /** Gross minus discounts (item subtotals). */
  readonly netMinorUnits: number;
  /** Count of completed orders in the window. */
  readonly transactions: number;
}

export interface DailyOmzetPoint {
  /** Local business day (YYYY-MM-DD). */
  readonly label: string;
  readonly omzetMinorUnits: number;
}

export interface HourlyOmzetPoint {
  /** Hour of day 0–23 (local business time). */
  readonly hour: number;
  readonly omzetMinorUnits: number;
}

export interface DayOfWeekPoint {
  /** 0 = Monday … 6 = Sunday. */
  readonly dow: number;
  readonly omzetMinorUnits: number;
}

export interface CategoryBreakdownRow {
  readonly name: string;
  readonly quantity: number;
  readonly salesMinorUnits: number;
}

export interface TopItemGroup {
  readonly categoryName: string;
  readonly items: {
    readonly productName: string;
    readonly quantity: number;
    readonly salesMinorUnits: number;
  }[];
}

export interface TopItemTableRow {
  readonly discountsMinorUnits: number;
  readonly grossMinorUnits: number;
  readonly netMinorUnits: number;
  readonly productId: string | null;
  readonly productName: string;
  readonly quantity: number;
}

/** Completed, non-deleted orders in the window (helper shared by queries). */
const orderWindowConditions = (range: PeriodRange) => {
  const conditions = [
    isNull(TABLE.orders.deletedAt),
    // Paid at commit — preparing orders are revenue too.
    inArray(TABLE.orders.status, ["preparing", "completed"]),
    gte(TABLE.orders.createdAt, range.from),
    lt(TABLE.orders.createdAt, range.to),
  ];
  const outletId = currentOutletId();
  if (outletId) {
    conditions.push(eq(TABLE.orders.outletId, outletId));
  }
  return conditions;
};

interface OrderRowLike {
  readonly createdAt: string;
  readonly deletedAt?: unknown;
  readonly id: string;
  readonly paymentMethod: string | null;
  readonly status?: unknown;
  readonly totalMinorUnits: number;
}

/** Fetch orders, then re-assert the completion guards in JS — the SQL
 * `where` is primary, this is defense against stale caches/resurrected
 * rows (sync server-wins upserts can revive soft-deleted data). */
const completedOrderRows = async (
  range: PeriodRange
): Promise<OrderRowLike[]> => {
  const rows: OrderRowLike[] = await db
    .select({
      id: TABLE.orders.id,
      totalMinorUnits: TABLE.orders.totalMinorUnits,
      paymentMethod: TABLE.orders.paymentMethod,
      createdAt: TABLE.orders.createdAt,
      status: TABLE.orders.status,
      deletedAt: TABLE.orders.deletedAt,
    })
    .from(TABLE.orders)
    .where(and(...orderWindowConditions(range)));
  const kept = rows.filter(
    (r) =>
      (r.status === "preparing" || r.status === "completed") &&
      r.deletedAt == null
  );
  log.info("orders_fetched", { fetched: rows.length, kept: kept.length });
  return kept;
};

/**
 * Order items belonging to the window's completed orders. Items are
 * filtered by orderId (not createdAt) so items of cancelled orders never
 * leak into sales figures.
 */
const completedOrderItemRows = async (
  range: PeriodRange
): Promise<ItemRowLike[]> => {
  const orderRows = await completedOrderRows(range);
  if (orderRows.length === 0) {
    return [];
  }
  const ids = orderRows.map((o) => o.id);
  const rows: ItemRowLike[] = await db
    .select({
      orderId: TABLE.orderItems.orderId,
      originalPriceMinorUnits: TABLE.orderItems.originalPriceMinorUnits,
      productId: TABLE.orderItems.productId,
      productName: TABLE.orderItems.productName,
      quantity: TABLE.orderItems.quantity,
      subtotalMinorUnits: TABLE.orderItems.subtotalMinorUnits,
      unitPriceMinorUnits: TABLE.orderItems.unitPriceMinorUnits,
    })
    .from(TABLE.orderItems)
    .where(
      and(
        isNull(TABLE.orderItems.deletedAt),
        inArray(TABLE.orderItems.orderId, ids)
      )
    );
  return rows;
};

interface ItemRowLike {
  readonly orderId: string;
  readonly originalPriceMinorUnits: number | null;
  readonly productId: string | null;
  readonly productName: string;
  readonly quantity: number;
  readonly subtotalMinorUnits: number;
  readonly unitPriceMinorUnits: number;
}

/** Gross (pre-discount) value of an item row. */
const itemGross = (r: ItemRowLike): number =>
  (r.originalPriceMinorUnits ?? r.unitPriceMinorUnits) * r.quantity;

/** Get a Moka-style summary: gross / discounts / net / transactions / avg. */
export async function getSalesSummary(
  range: PeriodRange
): Promise<SalesSummary> {
  const [orderRows, itemRows] = await Promise.all([
    completedOrderRows(range),
    completedOrderItemRows(range),
  ]);

  let gross = 0;
  let net = 0;
  for (const r of itemRows) {
    gross += itemGross(r);
    net += r.subtotalMinorUnits;
  }
  const byMethod: Record<string, number> = {};
  for (const row of orderRows) {
    const method = row.paymentMethod ?? "draft";
    byMethod[method] = (byMethod[method] ?? 0) + row.totalMinorUnits;
  }
  const transactions = orderRows.length;

  return {
    grossMinorUnits: gross,
    discountsMinorUnits: gross - net,
    netMinorUnits: net,
    transactions,
    avgNetMinorUnits: transactions > 0 ? Math.round(net / transactions) : 0,
    byMethod,
  };
}

/** Local business day label for an ISO timestamp (device timezone). */
const businessDayLabel = (iso: string): string => {
  const d = new Date(iso);
  const y = d.getFullYear();
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${y}-${m}-${day}`;
};

export async function getDailyOmzet(
  range: PeriodRange
): Promise<DailyOmzetPoint[]> {
  const rows = await completedOrderRows(range);

  const buckets = new Map<string, number>();
  for (const row of rows) {
    const label = businessDayLabel(row.createdAt);
    buckets.set(label, (buckets.get(label) ?? 0) + row.totalMinorUnits);
  }
  return [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([label, omzetMinorUnits]) => ({ label, omzetMinorUnits }));
}

/** Hourly omzet across the window (peak-hour detection). */
export async function getHourlyOmzet(
  range: PeriodRange
): Promise<HourlyOmzetPoint[]> {
  const rows = await completedOrderRows(range);

  const byHour = new Map<number, number>();
  for (const row of rows) {
    const hour = new Date(row.createdAt).getHours();
    byHour.set(hour, (byHour.get(hour) ?? 0) + row.totalMinorUnits);
  }
  return Array.from({ length: 24 }, (_, hour) => ({
    hour,
    omzetMinorUnits: byHour.get(hour) ?? 0,
  }));
}

/** Gross sales grouped by day of week — Monday (0) through Sunday (6). */
export async function getDayOfWeekSales(
  range: PeriodRange
): Promise<DayOfWeekPoint[]> {
  const rows = await completedOrderRows(range);

  const byDow = new Map<number, number>();
  for (const row of rows) {
    // JS getDay(): 0 = Sunday … 6 = Saturday → Mon-based index.
    const jsDay = new Date(row.createdAt).getDay();
    const dow = (jsDay + 6) % 7;
    byDow.set(dow, (byDow.get(dow) ?? 0) + row.totalMinorUnits);
  }
  return Array.from({ length: 7 }, (_, dow) => ({
    dow,
    omzetMinorUnits: byDow.get(dow) ?? 0,
  }));
}

/** Category name for every product (and the "Tanpa kategori" fallback). */
const categoryNameLookup = async (): Promise<Map<string, string>> => {
  const productRows: { categoryId: string | null; id: string }[] = await db
    .select({ id: TABLE.products.id, categoryId: TABLE.products.categoryId })
    .from(TABLE.products)
    .where(and(isNull(TABLE.products.deletedAt)));
  const categoryRows: { id: string; name: string }[] = await db
    .select({ id: TABLE.categories.id, name: TABLE.categories.name })
    .from(TABLE.categories)
    .where(and(isNull(TABLE.categories.deletedAt)));

  const categoryNameById = new Map(categoryRows.map((c) => [c.id, c.name]));
  const productNameToCategory = new Map<string, string>();
  for (const p of productRows) {
    const name = p.categoryId
      ? (categoryNameById.get(p.categoryId) ?? "Tanpa kategori")
      : "Tanpa kategori";
    productNameToCategory.set(p.id, name);
  }
  return productNameToCategory;
};

const NO_CATEGORY = "Tanpa kategori";

/** Quantity + sales per category (drives both category donuts). */
export async function getCategoryBreakdown(
  range: PeriodRange
): Promise<CategoryBreakdownRow[]> {
  const [itemRows, productCategory] = await Promise.all([
    completedOrderItemRows(range),
    categoryNameLookup(),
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

/** Top items per category by quantity (small-multiples source). */
export async function getTopItemsByCategory(
  range: PeriodRange,
  perCategoryLimit = 5
): Promise<TopItemGroup[]> {
  const [itemRows, productCategory] = await Promise.all([
    completedOrderItemRows(range),
    categoryNameLookup(),
  ]);

  // category → itemKey → acc
  const groups = new Map<
    string,
    Map<
      string,
      { productName: string; quantity: number; salesMinorUnits: number }
    >
  >();
  for (const r of itemRows) {
    const categoryName = r.productId
      ? (productCategory.get(r.productId) ?? NO_CATEGORY)
      : NO_CATEGORY;
    const key = r.productId ?? `name:${r.productName}`;
    const items = groups.get(categoryName) ?? new Map();
    const acc = items.get(key) ?? {
      productName: r.productName,
      quantity: 0,
      salesMinorUnits: 0,
    };
    acc.quantity += r.quantity;
    acc.salesMinorUnits += r.subtotalMinorUnits;
    items.set(key, acc);
    groups.set(categoryName, items);
  }

  return [...groups.entries()]
    .map(([categoryName, items]) => ({
      categoryName,
      items: [...items.values()]
        .sort((a, b) => b.quantity - a.quantity)
        .slice(0, perCategoryLimit),
    }))
    .sort(
      (a, b) =>
        b.items.reduce((s, i) => s + i.salesMinorUnits, 0) -
        a.items.reduce((s, i) => s + i.salesMinorUnits, 0)
    );
}

export interface PurchasesTotal {
  /** Σ receivedQty × unitCost over receipts received in the period. */
  readonly spendMinorUnits: number;
}

export interface CashExpenses {
  /** Spend per movement category (uncategorised → "lainnya"). */
  readonly byCategory: Record<string, number>;
  /** Σ manual cash-out movement amounts in the period. */
  readonly totalMinorUnits: number;
}

/**
 * Pengeluaran: manual cash-out movements (Uang Keluar) recorded in wallets
 * during the period. Real recorded spend — sale deposits (type "sale"),
 * capital injections ("cash_in"), and transfers are excluded.
 */
export async function getCashExpenses(
  range: PeriodRange
): Promise<CashExpenses> {
  const conditions = [
    isNull(TABLE.walletTransactions.deletedAt),
    eq(TABLE.walletTransactions.type, "cash_out"),
    gte(TABLE.walletTransactions.createdAt, range.from),
    lt(TABLE.walletTransactions.createdAt, range.to),
  ];
  const outletId = currentOutletId();
  if (outletId) {
    conditions.push(eq(TABLE.walletTransactions.outletId, outletId));
  }

  const rows: {
    amountMinorUnits: number;
    category: string | null;
    createdAt: string;
    deletedAt: unknown;
    type: string;
  }[] = await db
    .select({
      amountMinorUnits: TABLE.walletTransactions.amountMinorUnits,
      category: TABLE.walletTransactions.category,
      createdAt: TABLE.walletTransactions.createdAt,
      deletedAt: TABLE.walletTransactions.deletedAt,
      type: TABLE.walletTransactions.type,
    })
    .from(TABLE.walletTransactions)
    .where(and(...conditions));

  // JS re-guard: the SQL where is primary, this defends against stale
  // caches / resurrected rows (same pattern as completedOrderRows).
  let total = 0;
  const byCategory: Record<string, number> = {};
  for (const row of rows) {
    if (
      row.type !== "cash_out" ||
      row.deletedAt != null ||
      row.createdAt < range.from ||
      row.createdAt >= range.to
    ) {
      continue;
    }
    total += row.amountMinorUnits;
    const key = row.category ?? "lainnya";
    byCategory[key] = (byCategory[key] ?? 0) + row.amountMinorUnits;
  }
  return { totalMinorUnits: total, byCategory };
}

/** Total ingredient/supply purchases (goods receipts) in the period. */
export async function getPurchasesTotal(
  range: PeriodRange
): Promise<PurchasesTotal> {
  const [lines, receipts] = await Promise.all([
    db
      .select({
        goodsReceiptId: TABLE.goodsReceiptLines.goodsReceiptId,
        receivedQty: TABLE.goodsReceiptLines.receivedQty,
        unitCostMinorUnits: TABLE.goodsReceiptLines.unitCostMinorUnits,
      })
      .from(TABLE.goodsReceiptLines)
      .where(and(isNull(TABLE.goodsReceiptLines.deletedAt))),
    db
      .select({
        id: TABLE.goodsReceipts.id,
        receivedAt: TABLE.goodsReceipts.receivedAt,
        deletedAt: TABLE.goodsReceipts.deletedAt,
      })
      .from(TABLE.goodsReceipts)
      .where(and(isNull(TABLE.goodsReceipts.deletedAt))),
  ]);

  const inWindow = new Set(
    receipts
      .filter((r) => r.receivedAt >= range.from && r.receivedAt < range.to)
      .map((r) => r.id)
  );

  let spend = 0;
  for (const line of lines) {
    if (!inWindow.has(line.goodsReceiptId) || line.unitCostMinorUnits == null) {
      continue;
    }
    spend += line.receivedQty * line.unitCostMinorUnits;
  }
  return { spendMinorUnits: Math.round(spend) };
}

export interface ManagedCost {
  /** Σ recipe ingredient cost over sold items in the period. */
  readonly costMinorUnits: number;
  /** Net sales of items whose cost was computable (recipe coverage). */
  readonly coveredNetMinorUnits: number;
}

/** Latest non-null purchase price per ingredient (all history). */
const latestCostMap = (
  costLines: readonly {
    targetId: string;
    unitCostMinorUnits: number | null;
    createdAt: string;
  }[]
): Map<string, number> => {
  const lastCost = new Map<string, number>();
  const latestAt = new Map<string, string>();
  for (const line of costLines) {
    if (line.unitCostMinorUnits == null) {
      continue;
    }
    const prevAt = latestAt.get(line.targetId);
    if (prevAt === undefined || line.createdAt > prevAt) {
      lastCost.set(line.targetId, line.unitCostMinorUnits);
      latestAt.set(line.targetId, line.createdAt);
    }
  }
  return lastCost;
};

/**
 * Recipe-based cost of goods for the period: for every sold item that has a
 * recipe, cost = Σ (qtyPerUnit × ingredient's latest purchase price) × qty.
 * Items without a recipe (or with ingredients never purchased) are honestly
 * excluded — `coveredNetMinorUnits` tells how much of net sales was costed.
 */
export async function getManagedCost(range: PeriodRange): Promise<ManagedCost> {
  const [itemRows, recipes, costLines] = await Promise.all([
    completedOrderItemRows(range),
    db
      .select({
        productId: TABLE.productIngredients.productId,
        ingredientId: TABLE.productIngredients.ingredientId,
        qtyPerUnit: TABLE.productIngredients.qtyPerUnit,
      })
      .from(TABLE.productIngredients)
      .where(and(isNull(TABLE.productIngredients.deletedAt))),
    db
      .select({
        targetId: TABLE.goodsReceiptLines.targetId,
        unitCostMinorUnits: TABLE.goodsReceiptLines.unitCostMinorUnits,
        createdAt: TABLE.goodsReceiptLines.createdAt,
      })
      .from(TABLE.goodsReceiptLines)
      .where(and(isNull(TABLE.goodsReceiptLines.deletedAt))),
  ]);

  // Latest non-null purchase price per ingredient (all history).
  const lastCost = latestCostMap(costLines);

  const recipesByProduct = new Map<
    string,
    { ingredientId: string; qtyPerUnit: number }[]
  >();
  for (const r of recipes) {
    const list = recipesByProduct.get(r.productId) ?? [];
    list.push({ ingredientId: r.ingredientId, qtyPerUnit: r.qtyPerUnit });
    recipesByProduct.set(r.productId, list);
  }

  let cost = 0;
  let coveredNet = 0;
  for (const item of itemRows) {
    if (!item.productId) {
      continue;
    }
    const lines = recipesByProduct.get(item.productId);
    if (!lines || lines.length === 0) {
      continue;
    }
    let itemCost = 0;
    let hasKnownCost = false;
    for (const line of lines) {
      const unit = lastCost.get(line.ingredientId);
      if (unit === undefined) {
        continue;
      }
      itemCost += line.qtyPerUnit * unit * item.quantity;
      hasKnownCost = true;
    }
    if (hasKnownCost) {
      cost += itemCost;
      coveredNet += item.subtotalMinorUnits;
    }
  }
  return { costMinorUnits: Math.round(cost), coveredNetMinorUnits: coveredNet };
}

/** Top items analytic table: gross / discounts / net per product. */
export async function getTopItemsTable(
  range: PeriodRange,
  limit = 20
): Promise<TopItemTableRow[]> {
  const itemRows = await completedOrderItemRows(range);

  interface Acc {
    discountsMinorUnits: number;
    grossMinorUnits: number;
    netMinorUnits: number;
    productId: string | null;
    productName: string;
    quantity: number;
  }
  const byProduct = new Map<string, Acc>();
  for (const r of itemRows) {
    const key = r.productId ?? `name:${r.productName}`;
    const acc = byProduct.get(key) ?? {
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
