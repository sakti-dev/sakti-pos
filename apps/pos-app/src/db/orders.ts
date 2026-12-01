import dayjs from "dayjs";
import { and, desc, eq, gte, inArray, isNull, like } from "drizzle-orm";
import { getSyncClient } from "~/lib/api/sync";
import {
  currentOutletId,
  currentOutletTimezone,
  currentRegisterId,
  outletChargeConfig,
} from "~/lib/auth/session";
import type {
  DraftOrder,
  HeldDraftPayload,
  OrderRepository,
} from "~/lib/sales/order-repository";
import type { CartLine, CompletedOrder } from "~/lib/sales/types";
import { computeTotals } from "~/lib/sales/types";
import { createLogger, newId } from "~/lib/utils";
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
/** order_items.variant_id source: the variant pseudo-modifier carried on
    the cart line (groupId "__variant__", optionId = product_variant id). */
function variantIdOf(line: {
  readonly modifiers: readonly { groupId: string; optionId: string }[];
}): string | null {
  return (
    line.modifiers.find((m) => m.groupId === "__variant__")?.optionId ?? null
  );
}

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
        id: newId(),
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
        note: order.payment.notes ?? null,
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
      // The variant travels as a pseudo-modifier (groupId "__variant__"):
      // it prices the line but must NOT land in order_item_modifiers —
      // it lives on order_items.variant_id instead.
      const variantId = variantIdOf(line);
      const saleModifiers = line.modifiers.filter(
        (m) => m.groupId !== "__variant__"
      );
      const [itemRow] = await tx
        .insert(TABLE.orderItems)
        .values({
          orderId: orderRow.id,
          outletId,
          productId: line.productId,
          productName: line.name,
          quantity: line.qty,
          variantId,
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

      for (const modifier of saleModifiers) {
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

      /* Stock decrement: guarded no-op for untracked targets (row-exists
         convention). A sold variant decrements ITS OWN stock. */
      if (variantId) {
        await decrementStockForSale(tx, "product_variant", variantId, line.qty);
      }
      if (line.productId && !variantId) {
        await decrementStockForSale(tx, "product", line.productId, line.qty);
        await applyRecipeDeductions(
          tx,
          recipesByProduct.get(line.productId) ?? [],
          line.productId,
          line.qty
        );
      }

      // Tracked modifier options (e.g. a flavor) decrement too — a no-op
      // for options nobody tracks stock of.
      for (const modifier of saleModifiers) {
        await decrementStockForSale(
          tx,
          "modifier_option",
          modifier.optionId,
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

/** An order_items row plus the display context the transaction list
 *  needs: which variant was bought and which modifiers were attached. */
export interface OrderEntryItem extends OrderItemRow {
  readonly modifierLabels: readonly string[];
  readonly variantName: string | null;
}

export interface OrderWithItems {
  readonly items: readonly OrderEntryItem[];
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
          // Drafts (held, unpaid) are cancellable too — no deposit exists,
          // so the reversal loop below is a natural no-op. Preparing (paid,
          // not yet made) and completed reverse their deposits. Cancelled
          // stays refused (idempotence).
          inArray(TABLE.orders.status, ["draft", "preparing", "completed"])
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
          id: newId(),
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

/* ── Held tabs (draft orders) ────────────────────────────────────────── */

type OrderItemModifierRow = typeof TABLE.orderItemModifiers.$inferSelect;

/** Rehydrate cart lines from draft order items. Modifier picks fold back
 *  with synthesized ids — they are display-only in cart/receipt; the line
 *  price already carries every delta. */
async function cartLinesForItems(
  items: readonly OrderItemRow[]
): Promise<CartLine[]> {
  if (items.length === 0) {
    return [];
  }
  const modifierRows = (await db
    .select()
    .from(TABLE.orderItemModifiers)
    .where(
      inArray(
        TABLE.orderItemModifiers.orderItemId,
        items.map((i) => i.id)
      )
    )) as readonly OrderItemModifierRow[];
  const byItem = new Map<string, OrderItemModifierRow[]>();
  for (const m of modifierRows) {
    const list = byItem.get(m.orderItemId) ?? [];
    list.push(m);
    byItem.set(m.orderItemId, list);
  }
  return items.map((item) => {
    const modifiers = (byItem.get(item.id) ?? []).map((m, i) => ({
      groupId: m.modifierGroup ?? "",
      groupName: m.modifierGroup ?? "",
      label: m.modifierName ?? "",
      optionId: `${m.orderItemId}-${i}`,
      priceDelta: m.priceDeltaMinorUnits / 100,
    }));
    return {
      category: "Lainnya",
      imageAssetId: null,
      lineId: `line-${item.id}`,
      modifiers,
      name: item.productName,
      price: item.unitPriceMinorUnits / 100,
      productId: item.productId,
      qty: item.quantity,
    };
  });
}

/** Hold the cart as an unpaid draft tab. No deposit, no stock movement —
 *  both happen at payDraft. Items ride the outbox like any other insert. */
export async function holdDraft(
  payload: HeldDraftPayload
): Promise<{ orderId: string }> {
  const outletId = currentOutletId();
  if (!outletId) {
    throw new Error("holdDraft: no active outlet");
  }
  const now = dayjs().toISOString();
  const orderId = newId();
  await getSyncClient().writeTransaction(db, async (tx) => {
    const [orderRow] = await tx
      .insert(TABLE.orders)
      .values({
        id: orderId,
        outletId,
        ...(currentRegisterId() ? { registerId: currentRegisterId() } : {}),
        orderNumber: payload.orderNumber,
        totalMinorUnits: payload.totals.total * 100,
        // paymentMethod stays NULL — the tab is unpaid by definition.
        customerName: payload.customerName,
        note: payload.note ?? null,
        tableId: payload.tableId,
        taxMinorUnits: payload.totals.tax * 100,
        serviceChargeMinorUnits: payload.totals.serviceCharge * 100,
        taxPercentage: Math.round(payload.totals.taxRate * 100),
        serviceChargePercentage: Math.round(
          payload.totals.serviceChargeRate * 100
        ),
        status: "draft",
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    for (const line of payload.lines) {
      const [itemRow] = await tx
        .insert(TABLE.orderItems)
        .values({
          orderId: orderRow.id,
          outletId,
          productId: line.productId,
          productName: line.name,
          quantity: line.qty,
          variantId: variantIdOf(line),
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
      for (const modifier of line.modifiers.filter(
        (m) => m.groupId !== "__variant__"
      )) {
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
    }
    await getSyncClient().enqueueChange(tx, {
      operation: "insert",
      rowId: orderRow.id,
      table: TABLE.orders,
    });
  });
  orderLogger.info("draft_held", {
    customerName: payload.customerName,
    items: payload.lines.length,
    orderNumber: payload.orderNumber,
    total: payload.totals.total,
  });
  return { orderId };
}

async function readDraft(
  orderId: string
): Promise<(DraftOrder & { outletId: string }) | undefined> {
  const [row] = await db
    .select()
    .from(TABLE.orders)
    .where(
      and(
        eq(TABLE.orders.id, orderId),
        eq(TABLE.orders.status, "draft"),
        isNull(TABLE.orders.deletedAt)
      )
    );
  if (!row) {
    return;
  }
  return {
    createdAt: new Date(row.createdAt).getTime(),
    customerName: row.customerName,
    id: row.id,
    lines: await cartLinesForItems(await getOrderItems(orderId)),
    note: row.note,
    orderNumber: row.orderNumber,
    outletId: row.outletId,
    tableId: row.tableId,
    total: row.totalMinorUnits / 100,
  };
}

export async function getDraft(
  orderId: string
): Promise<DraftOrder | undefined> {
  const draft = await readDraft(orderId);
  if (!draft) {
    return;
  }
  const { outletId: _outletId, ...rest } = draft;
  return rest;
}

export async function listHeldDrafts(): Promise<DraftOrder[]> {
  const outletId = currentOutletId();
  const conditions = [
    eq(TABLE.orders.status, "draft"),
    isNull(TABLE.orders.deletedAt),
  ];
  if (outletId) {
    conditions.push(eq(TABLE.orders.outletId, outletId));
  }
  const rows = await db
    .select()
    .from(TABLE.orders)
    .where(and(...conditions))
    .orderBy(desc(TABLE.orders.createdAt));
  const result: DraftOrder[] = [];
  for (const row of rows) {
    result.push({
      createdAt: new Date(row.createdAt).getTime(),
      customerName: row.customerName,
      id: row.id,
      lines: await cartLinesForItems(await getOrderItems(row.id)),
      note: row.note,
      orderNumber: row.orderNumber,
      tableId: row.tableId,
      total: row.totalMinorUnits / 100,
    });
  }
  return result;
}

/**
 * Pay a held tab: replace its items with the (possibly edited) cart lines,
 * collect payment, deposit into the tab's wallet, decrement stock — the
 * exact side effects a fresh paid commit would have had. Moves
 * draft → preparing so revenue and reconciliation see it like any sale.
 */
export async function payDraft(input: {
  lines: readonly CartLine[];
  orderId: string;
  payment: CompletedOrder["payment"];
  paidByStaffId?: string;
}): Promise<CompletedOrder> {
  const draft = await readDraft(input.orderId);
  if (!draft) {
    throw new Error("Draft not found or already paid");
  }
  const now = dayjs().toISOString();
  const outletId = draft.outletId;
  const config = outletChargeConfig();
  const t = computeTotals(input.lines, {
    servicePercent: config.useServiceCharge
      ? config.serviceChargePercentage
      : 0,
    taxPercent: config.useTax ? config.taxPercentage : 0,
  });
  const isCash = input.payment.method === "cash";
  const paid = isCash ? (input.payment.cashTendered ?? 0) : t.total;
  const wallet = await resolveSaleWallet(input.payment.method).catch(
    () => undefined
  );

  const orderRow = await getSyncClient().writeTransaction(db, async (tx) => {
    const [updated] = await tx
      .update(TABLE.orders)
      .set({
        note: input.payment.notes ?? draft.note ?? null,
        amountPaidMinorUnits: paid * 100,
        changeAmountMinorUnits: Math.max(0, paid - t.total) * 100,
        ...(wallet ? { walletId: wallet.id } : {}),
        paymentMethod: input.payment.method,
        status: "preparing",
        totalMinorUnits: t.total * 100,
        taxMinorUnits: t.tax * 100,
        serviceChargeMinorUnits: t.serviceCharge * 100,
        taxPercentage: Math.round(t.taxRate * 100),
        serviceChargePercentage: Math.round(t.serviceChargeRate * 100),
        isSynced: false,
        updatedAt: now,
      })
      .where(
        and(
          eq(TABLE.orders.id, input.orderId),
          eq(TABLE.orders.status, "draft")
        )
      )
      .returning();
    if (!updated) {
      throw new Error("Draft not found or already paid");
    }
    await getSyncClient().enqueueChange(tx, {
      operation: "update",
      rowId: updated.id,
      table: TABLE.orders,
    });

    // Replace the item set wholesale — the cart is the source of truth for
    // an edited tab. Old draft items soft-delete; modifiers ride along.
    const oldItems = await getOrderItems(input.orderId);
    for (const item of oldItems) {
      const mods = await tx
        .update(TABLE.orderItemModifiers)
        .set({ deletedAt: now, isSynced: false, updatedAt: now })
        .where(eq(TABLE.orderItemModifiers.orderItemId, item.id))
        .returning({ id: TABLE.orderItemModifiers.id });
      for (const m of mods) {
        await getSyncClient().enqueueChange(tx, {
          operation: "update",
          rowId: m.id,
          table: TABLE.orderItemModifiers,
        });
      }
      const [softDeleted] = await tx
        .update(TABLE.orderItems)
        .set({ deletedAt: now, isSynced: false, updatedAt: now })
        .where(eq(TABLE.orderItems.id, item.id))
        .returning({ id: TABLE.orderItems.id });
      await getSyncClient().enqueueChange(tx, {
        operation: "update",
        rowId: softDeleted.id,
        table: TABLE.orderItems,
      });
    }

    const freshItems: OrderItemRow[] = [];
    for (const line of input.lines) {
      const [itemRow] = await tx
        .insert(TABLE.orderItems)
        .values({
          orderId: input.orderId,
          outletId,
          productId: line.productId,
          productName: line.name,
          quantity: line.qty,
          variantId: variantIdOf(line),
          unitPriceMinorUnits: line.price * 100,
          subtotalMinorUnits: line.price * line.qty * 100,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      freshItems.push(itemRow);
      await getSyncClient().enqueueChange(tx, {
        operation: "insert",
        rowId: itemRow.id,
        table: TABLE.orderItems,
      });
      const draftVariantId = variantIdOf(line);
      if (draftVariantId) {
        await decrementStockForSale(
          tx,
          "product_variant",
          draftVariantId,
          line.qty
        );
      }
      if (line.productId && !draftVariantId) {
        await decrementStockForSale(tx, "product", line.productId, line.qty);
      }
      for (const modifier of line.modifiers.filter(
        (m) => m.groupId !== "__variant__"
      )) {
        await decrementStockForSale(
          tx,
          "modifier_option",
          modifier.optionId,
          line.qty
        );
      }
    }

    if (wallet) {
      await applySaleDeposit(tx, {
        wallet,
        orderId: input.orderId,
        netAmountMinorUnits: t.total * 100,
        staffId: requireStaffId(),
        createdAt: now,
      });
    }
    return updated;
  });

  orderLogger.info("draft_paid", {
    method: input.payment.method,
    orderNumber: draft.orderNumber,
    total: t.total,
  });
  const items = await getOrderItems(input.orderId);
  const completed = rowToCompletedOrder(orderRow, items);
  // The rehydrated cart lines carry the edited prices the customer paid.
  return { ...completed, lines: [...input.lines] };
}

/** Abandon an unpaid tab: cancelled with attribution, no wallet movement. */
export async function cancelDraft(input: {
  cancelledByStaffId: string;
  orderId: string;
}): Promise<void> {
  const now = dayjs().toISOString();
  await getSyncClient().writeTransaction(db, async (tx) => {
    const [updated] = await tx
      .update(TABLE.orders)
      .set({
        cancelledByStaffId: input.cancelledByStaffId,
        isSynced: false,
        status: "cancelled",
        updatedAt: now,
      })
      .where(
        and(
          eq(TABLE.orders.id, input.orderId),
          eq(TABLE.orders.status, "draft")
        )
      )
      .returning({ id: TABLE.orders.id });
    if (!updated) {
      throw new Error("Draft not found or already settled");
    }
    await getSyncClient().enqueueChange(tx, {
      operation: "update",
      rowId: updated.id,
      table: TABLE.orders,
    });
  });
  orderLogger.info("draft_cancelled", { orderId: input.orderId });
}

/**
 * Replace a held tab's items and metadata after an edit (Lanjutkan →
 * cart changed → hold again). Old draft items soft-delete wholesale —
 * the cart is the source of truth. No deposit, no stock: the tab is
 * still unpaid.
 */
export async function updateDraft(
  orderId: string,
  payload: Omit<HeldDraftPayload, "orderNumber">
): Promise<void> {
  const draft = await readDraft(orderId);
  if (!draft) {
    throw new Error("Draft not found or already paid");
  }
  const now = dayjs().toISOString();
  const t = payload.totals;
  await getSyncClient().writeTransaction(db, async (tx) => {
    const [updated] = await tx
      .update(TABLE.orders)
      .set({
        customerName: payload.customerName,
        note: payload.note,
        tableId: payload.tableId,
        totalMinorUnits: t.total * 100,
        taxMinorUnits: t.tax * 100,
        serviceChargeMinorUnits: t.serviceCharge * 100,
        taxPercentage: Math.round(t.taxRate * 100),
        serviceChargePercentage: Math.round(t.serviceChargeRate * 100),
        isSynced: false,
        updatedAt: now,
      })
      .where(
        and(eq(TABLE.orders.id, orderId), eq(TABLE.orders.status, "draft"))
      )
      .returning({ id: TABLE.orders.id });
    if (!updated) {
      throw new Error("Draft not found or already paid");
    }
    await getSyncClient().enqueueChange(tx, {
      operation: "update",
      rowId: updated.id,
      table: TABLE.orders,
    });

    const oldItems = await getOrderItems(orderId);
    for (const item of oldItems) {
      const mods = await tx
        .update(TABLE.orderItemModifiers)
        .set({ deletedAt: now, isSynced: false, updatedAt: now })
        .where(eq(TABLE.orderItemModifiers.orderItemId, item.id))
        .returning({ id: TABLE.orderItemModifiers.id });
      for (const m of mods) {
        await getSyncClient().enqueueChange(tx, {
          operation: "update",
          rowId: m.id,
          table: TABLE.orderItemModifiers,
        });
      }
      const [softDeleted] = await tx
        .update(TABLE.orderItems)
        .set({ deletedAt: now, isSynced: false, updatedAt: now })
        .where(eq(TABLE.orderItems.id, item.id))
        .returning({ id: TABLE.orderItems.id });
      await getSyncClient().enqueueChange(tx, {
        operation: "update",
        rowId: softDeleted.id,
        table: TABLE.orderItems,
      });
    }

    for (const line of payload.lines) {
      const [itemRow] = await tx
        .insert(TABLE.orderItems)
        .values({
          orderId,
          outletId: draft.outletId,
          productId: line.productId,
          productName: line.name,
          quantity: line.qty,
          variantId: variantIdOf(line),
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
    }
  });
  orderLogger.info("draft_updated", {
    customerName: payload.customerName,
    items: payload.lines.length,
    total: t.total,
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

  async holdDraft(payload: HeldDraftPayload): Promise<{ orderId: string }> {
    return await holdDraft(payload);
  }

  async getDraft(orderId: string): Promise<DraftOrder | undefined> {
    return await getDraft(orderId);
  }

  async payDraft(
    orderId: string,
    lines: readonly CartLine[],
    payment: CompletedOrder["payment"]
  ): Promise<CompletedOrder> {
    return await payDraft({ lines, orderId, payment });
  }

  async cancelDraft(orderId: string): Promise<void> {
    const cancelledByStaffId = requireStaffId();
    await cancelDraft({ cancelledByStaffId, orderId });
  }

  async updateDraft(
    orderId: string,
    payload: Omit<HeldDraftPayload, "orderNumber">
  ): Promise<void> {
    await updateDraft(orderId, payload);
  }

  async listHeldDrafts(): Promise<DraftOrder[]> {
    return await listHeldDrafts();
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
/** Attach variant names + modifier labels to raw order_items rows —
 *  the display context every print/list surface needs. */
async function enrichOrderItems(
  items: readonly OrderItemRow[]
): Promise<OrderEntryItem[]> {
  const variantIds = [
    ...new Set(items.map((i) => i.variantId).filter((v) => v != null)),
  ];
  const variantNames = new Map<string, string>();
  if (variantIds.length > 0) {
    const vRows = await db
      .select({
        id: TABLE.productVariants.id,
        name: TABLE.productVariants.name,
      })
      .from(TABLE.productVariants)
      .where(inArray(TABLE.productVariants.id, variantIds));
    for (const v of vRows) {
      variantNames.set(v.id, v.name);
    }
  }
  const modifierRows = items.length
    ? (await db
        .select({
          orderItemId: TABLE.orderItemModifiers.orderItemId,
          label: TABLE.orderItemModifiers.modifierName,
        })
        .from(TABLE.orderItemModifiers)
        .where(
          and(
            isNull(TABLE.orderItemModifiers.deletedAt),
            inArray(
              TABLE.orderItemModifiers.orderItemId,
              items.map((i) => i.id)
            )
          )
        ))
    : [];
  const modifiersByItem = new Map<string, string[]>();
  for (const m of modifierRows) {
    if (!m.label) {
      continue;
    }
    const list = modifiersByItem.get(m.orderItemId) ?? [];
    list.push(m.label);
    modifiersByItem.set(m.orderItemId, list);
  }
  return items.map((item) => ({
    ...item,
    modifierLabels: modifiersByItem.get(item.id) ?? [],
    variantName: item.variantId
      ? (variantNames.get(item.variantId) ?? null)
      : null,
  }));
}

/** One order + enriched items (variant + modifier labels) — the meja
    dialog's print-bill reads a single draft through this. */
export async function getOrderEntry(
  orderId: string
): Promise<OrderWithItems | null> {
  const rows = await db
    .select()
    .from(TABLE.orders)
    .where(
      and(eq(TABLE.orders.id, orderId), isNull(TABLE.orders.deletedAt))
    )
    .limit(1);
  const order = rows[0];
  if (!order) {
    return null;
  }
  const items = await db
    .select()
    .from(TABLE.orderItems)
    .where(
      and(
        eq(TABLE.orderItems.orderId, orderId),
        isNull(TABLE.orderItems.deletedAt)
      )
    );
  return { items: await enrichOrderItems(items), order };
}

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
  const enriched = await enrichOrderItems(allItems);
  const byOrder = new Map<string, OrderEntryItem[]>();
  for (const item of enriched) {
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
