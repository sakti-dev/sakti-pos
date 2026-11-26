import dayjs from "dayjs";
import { and, desc, eq, gte, inArray, isNull, like } from "drizzle-orm";
import { getSyncClient } from "~/lib/api/sync";
import {
  currentOutletId,
  currentOutletTimezone,
  currentRegisterId,
} from "~/lib/auth/session";
import type { OrderRepository } from "~/lib/sales/order-repository";
import type { CompletedOrder } from "~/lib/sales/types";
import { createLogger } from "~/lib/utils";
import { db, TABLE } from "./index";
import { decrementStockForSale } from "./inventory";
import { getRecipesForProducts } from "./recipes";
import { applySaleDeposit, requireStaffId, resolveSaleWallet } from "./wallets";

export type OrderRow = typeof TABLE.orders.$inferSelect;
export type OrderItemRow = typeof TABLE.orderItems.$inferSelect;

const orderLogger = createLogger({
  domain: "POS",
  module: "orders",
});

/**
 * Persist a committed sale: one `orders` row + one `order_items` row per
 * line, in a single write transaction with sync enqueues. Money converts to
 * minor units at this seam (whole Rupiah in the sale loop). Tracked
 * product stock and recipe-linked ingredients are decremented in the
 * same transaction (guarded no-ops for untracked targets).
 */
export async function persistOrder(order: CompletedOrder): Promise<OrderRow> {
  const outletId = currentOutletId();
  if (!outletId) {
    throw new Error("persistOrder: no active outlet");
  }

  const now = dayjs().toISOString();
  const registerId = currentRegisterId();

  /* Recipe lookup before the write — one batched query. */
  const productIds = [
    ...new Set(
      order.lines
        .map((line) => line.productId)
        .filter((id): id is string => id !== null)
    ),
  ];
  const recipeRows = await getRecipesForProducts(productIds);
  const recipesByProduct = new Map<string, typeof recipeRows>();
  for (const row of recipeRows) {
    const list = recipesByProduct.get(row.productId) ?? [];
    list.push(row);
    recipesByProduct.set(row.productId, list);
  }

  /* Wallet resolution before the write — deterministic re-seed makes this
     un-failable; a miss (deactivated seed) skips the deposit, never the sale. */
  const wallet = await resolveSaleWallet(order.payment.method).catch(
    () => undefined
  );

  return await getSyncClient().writeTransaction(db, async (tx) => {
    const [orderRow] = await tx
      .insert(TABLE.orders)
      .values({
        id: crypto.randomUUID(),
        outletId,
        ...(registerId ? { registerId } : {}),
        orderNumber: order.id,
        totalMinorUnits: order.total * 100,
        taxMinorUnits: order.tax * 100,
        serviceChargeMinorUnits: order.serviceCharge * 100,
        taxPercentage: Math.round(order.taxRate * 100),
        serviceChargePercentage: Math.round(order.serviceChargeRate * 100),
        paymentMethod: order.payment.method,
        amountPaidMinorUnits: order.paid * 100,
        changeAmountMinorUnits: order.change * 100,
        // Pay-first lifecycle: paid at commit, fulfilled later ("Selesaikan").
        status: "preparing",
        ...(wallet ? { walletId: wallet.id } : {}),
        createdAt: order.createdAt
          ? new Date(order.createdAt).toISOString()
          : now,
        updatedAt: now,
      })
      .returning();
    await getSyncClient().enqueueChange(tx, {
      operation: "insert",
      rowId: orderRow.id,
      table: TABLE.orders,
    });

    for (const line of order.lines) {
      const [itemRow] = await tx
        .insert(TABLE.orderItems)
        .values({
          orderId: orderRow.id,
          outletId,
          productId: line.productId,
          productName: line.name,
          quantity: line.qty,
          unitPriceMinorUnits: line.price * 100,
          subtotalMinorUnits: line.price * line.qty * 100,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      await getSyncClient().enqueueChange(tx, {
        operation: "insert",
        rowId: itemRow.id,
        table: TABLE.orderItems,
      });

      for (const modifier of line.modifiers) {
        const [modifierRow] = await tx
          .insert(TABLE.orderItemModifiers)
          .values({
            orderItemId: itemRow.id,
            outletId,
            modifierGroup: modifier.groupName,
            modifierName: modifier.label,
            priceDeltaMinorUnits: modifier.priceDelta * 100,
            quantity: 1,
            createdAt: now,
            updatedAt: now,
          })
          .returning();
        await getSyncClient().enqueueChange(tx, {
          operation: "insert",
          rowId: modifierRow.id,
          table: TABLE.orderItemModifiers,
        });
      }

      /* Stock decrement: guarded no-op for untracked products
         (row-exists convention); modifiers never change quantity. */
      if (line.productId) {
        await decrementStockForSale(tx, "product", line.productId, line.qty);
        await applyRecipeDeductions(
          tx,
          recipesByProduct.get(line.productId) ?? [],
          line.productId,
          line.qty
        );
      }
    }

    /* Wallet deposit at the tail: order failure ⇒ no wallet write. The
       drawer keeps the order total — the change handed back was funded by
       the over-tender, so total is already net of change. */
    if (wallet) {
      await applySaleDeposit(tx, {
        wallet,
        orderId: orderRow.id,
        netAmountMinorUnits: order.total * 100,
        staffId: requireStaffId(),
        createdAt: now,
      });
    }

    return orderRow;
  });
}

/** The drizzle transaction handle writeTransaction hands to callbacks. */
type DbTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Recipe deduction: qtyPerUnit × line qty per linked bahan. Guarded
 * per ingredient — failures log (POS:RECIPE_DEDUCTION_FAILED) and
 * continue so a committed sale is never aborted.
 */
async function applyRecipeDeductions(
  tx: DbTx,
  recipes: readonly { ingredientId: string; qtyPerUnit: number }[],
  productId: string,
  lineQty: number
): Promise<void> {
  for (const recipe of recipes) {
    try {
      await decrementStockForSale(
        tx,
        "ingredient",
        recipe.ingredientId,
        recipe.qtyPerUnit * lineQty
      );
    } catch (error) {
      orderLogger.warn("recipe_deduction_failed", {
        ingredientId: recipe.ingredientId,
        error: String(error),
        productId,
      });
    }
  }
}

export interface OrderWithItems {
  readonly items: readonly OrderItemRow[];
  readonly order: OrderRow;
}

export async function listOrders(limit = 50): Promise<OrderRow[]> {
  const outletId = currentOutletId();
  const conditions = [isNull(TABLE.orders.deletedAt)];
  if (outletId) {
    conditions.push(eq(TABLE.orders.outletId, outletId));
  }
  return await db
    .select()
    .from(TABLE.orders)
    .where(and(...conditions))
    .orderBy(desc(TABLE.orders.createdAt))
    .limit(limit);
}

export async function getOrderItems(orderId: string): Promise<OrderItemRow[]> {
  return await db
    .select()
    .from(TABLE.orderItems)
    .where(eq(TABLE.orderItems.orderId, orderId));
}

/**
 * Cancel a completed order with full attribution: who triggered the cancel
 * and, when a kasir initiated it, which manager/owner approved by PIN.
 * Status + attribution ride the sync outbox like any other order update.
 */
export async function cancelOrder(input: {
  orderId: string;
  cancelledByStaffId: string;
  approvedByStaffId: string | null;
}): Promise<void> {
  const now = dayjs().toISOString();
  await getSyncClient().writeTransaction(db, async (tx) => {
    const updated = await tx
      .update(TABLE.orders)
      .set({
        status: "cancelled",
        cancelledByStaffId: input.cancelledByStaffId,
        approvedByStaffId: input.approvedByStaffId,
        isSynced: false,
        updatedAt: now,
      })
      .where(
        and(
          eq(TABLE.orders.id, input.orderId),
          // Both fulfilment states are cancellable — preparing (paid, not
          // yet made) and completed. Cancelled stays refused (idempotence).
          inArray(TABLE.orders.status, ["preparing", "completed"])
        )
      )
      .returning({ id: TABLE.orders.id });

    const row = updated[0];
    if (!row) {
      throw new Error("Order not found or already cancelled");
    }

    await getSyncClient().enqueueChange(tx, {
      operation: "update",
      rowId: row.id,
      table: TABLE.orders,
    });

    // Reverse the sale's wallet deposits — a cancellation hands the money
    // back to the customer, so the drawer/wallets must not keep it. Mirror
    // entries are negative "sale" ledger rows: they net the shift-window
    // totals and the wallet balances without a new ledger type.
    const deposits = await tx
      .select({
        amountMinorUnits: TABLE.walletTransactions.amountMinorUnits,
        outletId: TABLE.walletTransactions.outletId,
        walletId: TABLE.walletTransactions.walletId,
      })
      .from(TABLE.walletTransactions)
      .where(
        and(
          eq(TABLE.walletTransactions.referenceId, input.orderId),
          eq(TABLE.walletTransactions.type, "sale")
        )
      );

    for (const deposit of deposits) {
      const reversalAmount = deposit.amountMinorUnits * -1;
      const [ledgerRow] = await tx
        .insert(TABLE.walletTransactions)
        .values({
          id: crypto.randomUUID(),
          outletId: deposit.outletId,
          walletId: deposit.walletId,
          type: "sale",
          amountMinorUnits: reversalAmount,
          category: null,
          referenceId: input.orderId,
          notes: "Pembatalan pesanan",
          createdByStaffId: input.cancelledByStaffId,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      await getSyncClient().enqueueChange(tx, {
        operation: "insert",
        rowId: ledgerRow.id,
        table: TABLE.walletTransactions,
      });

      const [wallet] = await tx
        .select({
          currentBalanceMinorUnits: TABLE.wallets.currentBalanceMinorUnits,
        })
        .from(TABLE.wallets)
        .where(eq(TABLE.wallets.id, deposit.walletId));

      await tx
        .update(TABLE.wallets)
        .set({
          currentBalanceMinorUnits:
            (wallet?.currentBalanceMinorUnits ?? 0) + reversalAmount,
          isSynced: false,
          updatedAt: now,
        })
        .where(eq(TABLE.wallets.id, deposit.walletId));
      await getSyncClient().enqueueChange(tx, {
        operation: "update",
        rowId: deposit.walletId,
        table: TABLE.wallets,
      });
    }
  });
}

/**
 * Fulfill a preparing order: the kitchen finished and the customer received
 * it. Attribution rides the sync outbox like any other order update.
 */
export async function fulfillOrder(input: {
  readonly fulfilledByStaffId: string;
  readonly orderId: string;
}): Promise<void> {
  const now = dayjs().toISOString();
  await getSyncClient().writeTransaction(db, async (tx) => {
    const updated = await tx
      .update(TABLE.orders)
      .set({
        status: "completed",
        approvedByStaffId: input.fulfilledByStaffId,
        isSynced: false,
        updatedAt: now,
      })
      .where(
        and(
          eq(TABLE.orders.id, input.orderId),
          eq(TABLE.orders.status, "preparing")
        )
      )
      .returning({ id: TABLE.orders.id });

    const row = updated[0];
    if (!row) {
      throw new Error("Order not found or already fulfilled");
    }

    await getSyncClient().enqueueChange(tx, {
      operation: "update",
      rowId: row.id,
      table: TABLE.orders,
    });
  });
}

/**
 * Repository adapter persisting committed orders to the synced database.
 * `commit` is the path that matters in production; `get`/`list` map rows
 * back to the in-memory shape (category/image snapshots degrade).
 */
/** Business date (YYYY-MM-DD) in the outlet's configured timezone. */
export function businessDate(now: Date = new Date()): string {
  const tz = currentOutletTimezone();
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(now);
  } catch {
    return new Intl.DateTimeFormat("en-CA").format(now);
  }
}

/**
 * Next order number `YYYY-MM-DD-NNN` per spec orders R4: max existing
 * suffix for today's business date, incremented (001 when none).
 */
export async function nextOrderNumber(): Promise<string> {
  const date = businessDate();
  const rows = await db
    .select({ orderNumber: TABLE.orders.orderNumber })
    .from(TABLE.orders)
    .where(like(TABLE.orders.orderNumber, `${date}-%`));
  let max = 0;
  for (const row of rows) {
    const suffix = Number.parseInt(row.orderNumber.slice(date.length + 1), 10);
    if (Number.isInteger(suffix) && suffix > max) {
      max = suffix;
    }
  }
  return `${date}-${String(max + 1).padStart(3, "0")}`;
}

export class DrizzleOrderRepository implements OrderRepository {
  async commit(order: CompletedOrder): Promise<void> {
    await persistOrder(order);
  }

  async nextOrderNumber(): Promise<string> {
    return await nextOrderNumber();
  }

  async get(id: string): Promise<CompletedOrder | undefined> {
    const [row] = await db
      .select()
      .from(TABLE.orders)
      .where(eq(TABLE.orders.id, id));
    if (!row) {
      return;
    }
    const items = await getOrderItems(id);
    return rowToCompletedOrder(row, items);
  }

  async list(): Promise<readonly CompletedOrder[]> {
    const rows = await listOrders(100);
    const result: CompletedOrder[] = [];
    for (const row of rows) {
      const items = await getOrderItems(row.id);
      result.push(rowToCompletedOrder(row, items));
    }
    return result;
  }
}

function toPayMethod(
  value: string | null
): CompletedOrder["payment"]["method"] {
  return value === "qris_static" ? "qris_static" : "cash";
}

function rowToCompletedOrder(
  row: OrderRow,
  items: readonly OrderItemRow[]
): CompletedOrder {
  const total = row.totalMinorUnits / 100;
  const paid = (row.amountPaidMinorUnits ?? row.totalMinorUnits) / 100;
  const lines = items.map((item) => ({
    category: "",
    imageAssetId: null,
    lineId: item.id,
    modifiers: [],
    name: item.productName,
    price: item.unitPriceMinorUnits / 100,
    productId: item.productId ?? item.id,
    qty: item.quantity,
  }));
  return {
    change: (row.changeAmountMinorUnits ?? 0) / 100,
    createdAt: new Date(row.createdAt).getTime(),
    id: row.orderNumber,
    lines,
    paid,
    payment: { method: toPayMethod(row.paymentMethod) },
    serviceCharge: (row.serviceChargeMinorUnits ?? 0) / 100,
    serviceChargeRate: (row.serviceChargePercentage ?? 0) / 100,
    subtotal: items.reduce((s, i) => s + i.subtotalMinorUnits / 100, 0),
    tax: (row.taxMinorUnits ?? 0) / 100,
    taxRate: (row.taxPercentage ?? 0) / 100,
    total,
  };
}

/** Recent orders with their items in two queries (no N+1 IPC). */
export async function listRecentOrderEntries(
  limit = 50
): Promise<readonly OrderWithItems[]> {
  const rows = await listOrders(limit);
  if (rows.length === 0) {
    return [];
  }
  const outletId = currentOutletId();
  const conditions = [isNull(TABLE.orderItems.deletedAt)];
  if (outletId) {
    conditions.push(eq(TABLE.orderItems.outletId, outletId));
  }
  const allItems = await db
    .select()
    .from(TABLE.orderItems)
    .where(and(...conditions));
  const byOrder = new Map<string, OrderItemRow[]>();
  for (const item of allItems) {
    const list = byOrder.get(item.orderId) ?? [];
    list.push(item);
    byOrder.set(item.orderId, list);
  }
  return rows.map((order) => ({
    items: byOrder.get(order.id) ?? [],
    order,
  }));
}

export interface TodayOrderStats {
  readonly byMethod: Readonly<Record<string, number>>;
  readonly count: number;
  readonly totalMinorUnits: number;
}

/** Today's completed-order totals for the active outlet. */
export async function getTodayOrderStats(): Promise<TodayOrderStats> {
  const outletId = currentOutletId();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const startIso = startOfDay.toISOString();

  const conditions: ReturnType<typeof eq>[] = [
    isNull(TABLE.orders.deletedAt),
    // Paid at commit — preparing orders are revenue too.
    inArray(TABLE.orders.status, ["preparing", "completed"]),
    gte(TABLE.orders.createdAt, startIso),
  ];
  if (outletId) {
    conditions.push(eq(TABLE.orders.outletId, outletId));
  }
  const rows = await db
    .select({
      paymentMethod: TABLE.orders.paymentMethod,
      total: TABLE.orders.totalMinorUnits,
    })
    .from(TABLE.orders)
    .where(and(...conditions));

  const byMethod: Record<string, number> = {};
  let totalMinorUnits = 0;
  for (const row of rows) {
    const method = row.paymentMethod ?? "draft";
    byMethod[method] = (byMethod[method] ?? 0) + 1;
    totalMinorUnits += row.total;
  }
  return { byMethod, count: rows.length, totalMinorUnits };
}
