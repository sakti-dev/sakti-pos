/**
 * Sale session — the live, in-progress sale.
 *
 * Module-scope reactive singleton (matches the convention in
 * `pages/inventory/components/lib/store.ts`). The cart naturally survives
 * navigation across the sale loop (cash-register → payment → receipt),
 * which is exactly the gap this module closes.
 *
 * Ephemeral by design: even with a backend, the in-progress cart lives in
 * memory until {@link commit} persists a {@link CompletedOrder} through the
 * {@link OrderRepository} seam.
 */

import { createStore, produce, reconcile } from "solid-js/store";
import { outletChargeConfig } from "~/lib/auth/session";
import { createLogger } from "~/lib/utils";
import { type DraftOrder, orderRepository } from "./order-repository";
import {
  type CartLine,
  type CompletedOrder,
  categoryLabel,
  computeTotals,
  type LineModifier,
  type OrderTotals,
  type PayMethod,
  type PaymentDetails,
  type Product,
} from "./types";

const DEFAULT_PAYMENT: PaymentDetails = { method: "cash" };

const saleLogger = createLogger({
  domain: "POS",
  module: "sale-session",
});

const [cart, setCart] = createStore<CartLine[]>([]);
const [payment, setPaymentState] = createStore<PaymentDetails>({
  ...DEFAULT_PAYMENT,
});
let lastOrder: CompletedOrder | undefined;
/** Set while the cart represents a held tab being continued/edited/paid. */
let draftOrderId: string | undefined;
let draftCustomerName: string | null = null;
let draftNote: string | null = null;
let draftTableId: string | null = null;

/* ── reads ─────────────────────────────────────────────────────── */

/** Current cart lines. Reactive. */
export function getCart(): readonly CartLine[] {
  return cart;
}

/** Current payment details. Reactive. */
export function getPayment(): PaymentDetails {
  return payment;
}

/** The most recently committed order (for the receipt after a commit). */
export function lastCommittedOrder(): CompletedOrder | undefined {
  return lastOrder;
}

/** The held tab currently loaded into the cart, if any. */
export function activeDraftId(): string | undefined {
  return draftOrderId;
}

export function activeDraftCustomer(): string | null {
  return draftCustomerName;
}

export function activeDraftNote(): string | null {
  return draftNote;
}

/** Table of the continued tab — hold form prefills its table picker from this. */
export function activeDraftTableId(): string | null {
  return draftTableId;
}

/** Subtotal/charges/total for the current cart. Recomputed per read;
 * charge rates come from the outlet's persisted configuration. */
export function totals(): OrderTotals {
  const config = outletChargeConfig();
  return computeTotals(cart, {
    taxPercent: config.useTax ? config.taxPercentage : 0,
    servicePercent: config.useServiceCharge
      ? config.serviceChargePercentage
      : 0,
  });
}

/* ── cart mutations ────────────────────────────────────────────── */

let lineSeq = 0;

/** Merge key: same product + same modifier picks = same line. Custom
 *  lines (null product) never merge — each gets its own line. */
function signatureOf(
  productId: string | null,
  modifiers: readonly LineModifier[]
): string {
  const optionIds = modifiers
    .map((m) => m.optionId)
    .sort()
    .join("|");
  return `${productId}#${optionIds}`;
}

/** Add a product (or bump the matching line's qty). Same product with
 *  different modifier picks lands on its own line. `price` on the line is
 *  the effective unit price: base + Σ modifier deltas. */
export function addToCart(
  product: Product,
  categoryName: string,
  modifiers: readonly LineModifier[] = []
): void {
  const signature = signatureOf(product.id, modifiers);
  // An absolute-price variant (e.g. each flavor priced on its own) replaces
  // the product base; the first one wins and every other modifier still
  // adds its delta (base + Σ deltas is the unchanged legacy path).
  const absolute = modifiers.find((m) => m.absolutePrice != null);
  const delta = modifiers.reduce(
    (sum, m) => (m === absolute ? sum : sum + m.priceDelta),
    0
  );
  const base = absolute?.absolutePrice ?? product.price;
  setCart(
    produce((lines) => {
      const existing = lines.find(
        (l) => signatureOf(l.productId, l.modifiers) === signature
      );
      if (existing) {
        existing.qty += 1;
        return;
      }
      lines.push({
        productId: product.id,
        name: product.name,
        price: base + delta,
        category: categoryLabel(categoryName),
        imageAssetId: product.imageAssetId,
        lineId: `line-${Date.now()}-${lineSeq++}`,
        modifiers,
        qty: 1,
      });
    })
  );
}

/** Add a free-form "Item Bebas" line: a name and price typed at the
 *  register for something the catalog doesn't cover (custom portions,
 *  ad-hoc orders). Always its own line — never merged, no stock, no
 *  recipe, no modifiers. Counts as revenue like any other line. */
export function addCustomLine(name: string, price: number): void {
  setCart(
    produce((lines) => {
      lines.push({
        productId: null,
        name,
        price,
        category: "Item Bebas",
        imageAssetId: null,
        lineId: `line-${Date.now()}-${lineSeq++}`,
        modifiers: [],
        qty: 1,
      });
    })
  );
}

/** Hold the current cart as an unpaid draft tab. The cart clears; the tab
 *  stays visible in the held list and syncs to other devices. */
export async function holdDraft(
  opts: { customerName?: string; note?: string; tableId?: string } = {}
): Promise<{ orderId: string }> {
  if (cart.length === 0) {
    throw new Error("holdDraft: cannot hold an empty cart");
  }
  const t = totals();
  const customerName = opts.customerName?.trim() || null;
  const note = opts.note?.trim() || null;
  const tableId = opts.tableId ?? draftTableId;

  // Holding while editing a continued tab UPDATES that tab — a second
  // hold must never fork a stale duplicate of the same order.
  if (draftOrderId != null) {
    const orderId = draftOrderId;
    const held = await readSessionDraft(orderId);
    if (held) {
      await orderRepository.updateDraft(orderId, {
        customerName,
        lines: cart.map((l) => ({ ...l })),
        note,
        tableId,
        totals: t,
      });
      saleLogger.info("draft_updated", {
        customerName,
        note,
        orderNumber: orderId,
        tableId,
        total: t.total,
      });
      draftOrderId = undefined;
      draftCustomerName = null;
      draftNote = null;
      draftTableId = null;
      clearCart();
      return { orderId };
    }
    // The tab was cancelled elsewhere while its session lingered — hold
    // these items as a brand-new tab instead of dead-ending.
    saleLogger.warn("draft_session_stale", { orderId });
    draftOrderId = undefined;
    draftCustomerName = null;
    draftNote = null;
    draftTableId = null;
  }

  const orderNumber = await orderRepository.nextOrderNumber();
  const { orderId } = await orderRepository.holdDraft({
    customerName,
    lines: cart.map((l) => ({ ...l })),
    note,
    orderNumber,
    tableId,
    totals: t,
  });
  saleLogger.info("draft_held", {
    customerName,
    note,
    orderNumber,
    tableId,
    total: t.total,
  });
  clearCart();
  return { orderId };
}

/** Load a held tab into the cart for editing or payment. */
export async function continueDraft(orderId: string): Promise<void> {
  const draft = await orderRepository.getDraft(orderId);
  if (!draft) {
    throw new Error(`Held tab not found: ${orderId}`);
  }
  // The user's rule: continuing a tab REPLACES the live cart (reset first,
  // then load). The displaced cart's tab — if any — stays held in the DB
  // list, so nothing is lost; clearCart() also drops the stale session.
  clearCart();
  draftOrderId = draft.id;
  draftCustomerName = draft.customerName;
  draftNote = draft.note;
  draftTableId = draft.tableId;
  setCart(draft.lines.map((l) => ({ ...l })));
  // Prefill the payment screen with the tab's customer + note.
  setPaymentState({
    ...DEFAULT_PAYMENT,
    customerName: draft.customerName ?? undefined,
    notes: draft.note ?? undefined,
  });
}

/** Abandon a held tab without payment (no wallet movement). */
export async function abandonDraft(orderId: string): Promise<void> {
  await orderRepository.cancelDraft(orderId);
  if (draftOrderId === orderId) {
    draftOrderId = undefined;
    draftCustomerName = null;
    draftNote = null;
    draftTableId = null;
    clearCart();
  }
}

/** All held tabs (for the "Ditahan" list). */
export function listHeldDrafts() {
  return orderRepository.listHeldDrafts();
}

/** Increment a line's quantity by line id. */
export function increment(lineId: string): void {
  setCart(
    produce((lines) => {
      const line = lines.find((l) => l.lineId === lineId);
      if (line) {
        line.qty += 1;
      }
    })
  );
}

/** Decrement a line's quantity, removing it when it hits zero. */
export function decrement(lineId: string): void {
  setCart(
    produce((lines) => {
      const i = lines.findIndex((l) => l.lineId === lineId);
      if (i === -1) {
        return;
      }
      if (lines[i].qty <= 1) {
        lines.splice(i, 1);
        return;
      }
      lines[i].qty -= 1;
    })
  );
}

/** Remove a line outright. */
export function removeLine(lineId: string): void {
  setCart(
    produce((lines) => {
      const i = lines.findIndex((l) => l.lineId === lineId);
      if (i !== -1) {
        lines.splice(i, 1);
      }
    })
  );
}

/* ── payment mutations ─────────────────────────────────────────── */

/** Merge a patch into the current payment details. */
export function setPayment(patch: Partial<PaymentDetails>): void {
  setPaymentState(patch);
}

/** Switch the active payment method. */
export function setMethod(method: PayMethod): void {
  setPaymentState({ method });
}

/**
 * Read the session's held tab, tolerating a missing row or a repository
 * that rejects — a stale session must be detectable, not fatal.
 */
async function readSessionDraft(
  orderId: string
): Promise<DraftOrder | undefined> {
  try {
    return await orderRepository.getDraft(orderId);
  } catch {
    return;
  }
}

/* ── lifecycle ─────────────────────────────────────────────────── */

/** Clear the cart and reset payment details (start a fresh sale). */
export function clearCart(): void {
  draftTableId = null;
  setCart([]);
  setPaymentState(reconcile({ ...DEFAULT_PAYMENT }));
  // An empty cart is never a held-tab session — a stale draftOrderId here
  // would silently route the NEXT sale into payDraft of a tab the user
  // already forgot about (or that was cancelled from the list).
  draftOrderId = undefined;
  draftCustomerName = null;
  draftNote = null;
}

/**
 * Validate, persist, and clear the current sale. Returns the committed
 * order (also kept in memory for the receipt). Caller is responsible for
 * confirming cash tendered covers the total for cash payments before
 * calling. Persists through the active repository — a rejected promise
 * means the sale did NOT complete.
 *
 * @throws if the cart is empty.
 */
export async function commit(): Promise<CompletedOrder> {
  if (cart.length === 0) {
    throw new Error("commit: cannot commit an empty sale");
  }
  // Paying a held tab: replace its items, deposit, draft → preparing.
  if (draftOrderId != null) {
    const held = await readSessionDraft(draftOrderId);
    if (held) {
      const order = await orderRepository.payDraft(
        draftOrderId,
        cart.map((l) => ({ ...l })),
        { ...payment }
      );
      lastOrder = order;
      draftOrderId = undefined;
      draftCustomerName = null;
      draftNote = null;
      clearCart();
      return order;
    }
    // Held tab vanished (cancelled from the list or paid elsewhere) — a
    // stale session must never dead-end the register with an unretryable
    // error; sell the cart as a fresh order instead.
    saleLogger.warn("draft_session_stale", { orderId: draftOrderId });
    draftOrderId = undefined;
    draftCustomerName = null;
    draftNote = null;
  }
  const t = totals();
  const isCash = payment.method === "cash";
  const paid = isCash ? (payment.cashTendered ?? 0) : t.total;
  const order: CompletedOrder = {
    id: await orderRepository.nextOrderNumber(),
    lines: cart.map((l) => ({ ...l })),
    payment: { ...payment },
    subtotal: t.subtotal,
    tax: t.tax,
    taxRate: t.taxRate,
    serviceCharge: t.serviceCharge,
    serviceChargeRate: t.serviceChargeRate,
    total: t.total,
    paid,
    change: Math.max(0, paid - t.total),
    createdAt: Date.now(),
  };
  await orderRepository.commit(order);
  lastOrder = order;
  clearCart();
  return order;
}

/* ── test-only ─────────────────────────────────────────────────── */

/** TEST-ONLY: reset the singleton to a pristine empty sale. */
export function resetSaleSession(): void {
  setCart([]);
  setPaymentState(reconcile({ ...DEFAULT_PAYMENT }));
  lastOrder = undefined;
  draftOrderId = undefined;
  draftCustomerName = null;
  draftNote = null;
}
