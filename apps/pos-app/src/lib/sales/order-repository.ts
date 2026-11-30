/**
 * Order repository — the backend integration seam.
 *
 * The active binding persists committed orders to the local synced database
 * (`db/orders.ts` → `orders` + `order_items`); the in-memory implementation
 * remains for tests. Swap implementations via {@link setOrderRepository}.
 */

import type {
  CartLine,
  CompletedOrder,
  OrderTotals,
  PaymentDetails,
} from "./types";

/** An unpaid held tab (`orders.status = "draft"`). */
export interface DraftOrder {
  readonly createdAt: number;
  readonly customerName: string | null;
  readonly id: string;
  readonly lines: readonly CartLine[];
  readonly note: string | null;
  readonly orderNumber: string;
  /** Soft-ref dining_tables.id — null = customer-name tab / no seat. */
  readonly tableId: string | null;
  readonly total: number;
}

/** What the cart hands over when holding a tab. */
export interface HeldDraftPayload {
  readonly customerName: string | null;
  readonly lines: readonly CartLine[];
  readonly note: string | null;
  readonly orderNumber: string;
  /** Dine-in seat; sale-session already resolves the continued-tab default. */
  readonly tableId: string | null;
  readonly totals: OrderTotals;
}

export interface OrderRepository {
  /** Abandon an unpaid tab. No reversal — nothing was deposited. */
  cancelDraft(orderId: string): Promise<void>;
  /** Persist a committed order. Idempotent on `order.id`. */
  commit(order: CompletedOrder): void | Promise<void>;
  /** Fetch a single order by id, or undefined if unknown. */
  get(
    id: string
  ): CompletedOrder | undefined | Promise<CompletedOrder | undefined>;
  /** Load a held tab (items rehydrated as cart lines). */
  getDraft(
    orderId: string
  ): DraftOrder | undefined | Promise<DraftOrder | undefined>;
  /** Hold the cart as an unpaid draft tab. No money moves. */
  holdDraft(
    draft: HeldDraftPayload
  ): { orderId: string } | Promise<{ orderId: string }>;
  /** List all committed orders (oldest-first insertion order). */
  list(): readonly CompletedOrder[] | Promise<readonly CompletedOrder[]>;
  /** All currently held tabs, newest first. */
  listHeldDrafts(): Promise<readonly DraftOrder[]>;
  /** Next order number (`YYYY-MM-DD-NNN`, spec orders R4). */
  nextOrderNumber(): Promise<string>;
  /** Pay a held tab: replace items, deposit, move to preparing. */
  payDraft(
    orderId: string,
    lines: readonly CartLine[],
    payment: PaymentDetails
  ): Promise<CompletedOrder>;
  /** Replace a held tab's items/metadata (edit flow). No money moves. */
  updateDraft(
    orderId: string,
    draft: Omit<HeldDraftPayload, "orderNumber">
  ): void | Promise<void>;
}

/** In-memory reference implementation (tests and dev fallback). */
export class InMemoryOrderRepository implements OrderRepository {
  private readonly orders = new Map<string, CompletedOrder>();
  private readonly drafts = new Map<string, DraftOrder>();
  private readonly seqByDate = new Map<string, number>();

  commit(order: CompletedOrder): void {
    this.orders.set(order.id, order);
    // Paying a held tab consumes it.
    if (this.drafts.has(order.id)) {
      this.drafts.delete(order.id);
    }
  }

  nextOrderNumber(): Promise<string> {
    const date = new Date().toISOString().slice(0, 10);
    const next = (this.seqByDate.get(date) ?? 0) + 1;
    this.seqByDate.set(date, next);
    return Promise.resolve(`${date}-${String(next).padStart(3, "0")}`);
  }

  get(id: string): CompletedOrder | undefined {
    return this.orders.get(id);
  }

  list(): readonly CompletedOrder[] {
    return [...this.orders.values()];
  }

  holdDraft(draft: HeldDraftPayload): { orderId: string } {
    const orderId = `draft-${Date.now()}`;
    this.drafts.set(orderId, {
      createdAt: Date.now(),
      customerName: draft.customerName,
      id: orderId,
      lines: [...draft.lines],
      note: draft.note,
      orderNumber: draft.orderNumber,
      tableId: draft.tableId,
      total: draft.totals.total,
    });
    return { orderId };
  }

  getDraft(orderId: string): DraftOrder | undefined {
    return this.drafts.get(orderId);
  }

  updateDraft(
    orderId: string,
    draft: Omit<HeldDraftPayload, "orderNumber">
  ): void {
    const existing = this.drafts.get(orderId);
    if (!existing) {
      throw new Error(`unknown draft: ${orderId}`);
    }
    this.drafts.set(orderId, {
      ...existing,
      customerName: draft.customerName,
      lines: [...draft.lines],
      note: draft.note,
      tableId: draft.tableId,
      total: draft.totals.total,
    });
  }

  payDraft(
    orderId: string,
    _lines: readonly CartLine[],
    payment: PaymentDetails
  ): Promise<CompletedOrder> {
    const draft = this.drafts.get(orderId);
    if (!draft) {
      return Promise.reject(new Error(`unknown draft: ${orderId}`));
    }
    const subtotal = draft.lines.reduce((s, l) => s + l.price * l.qty, 0);
    const total = subtotal;
    const paid =
      payment.method === "cash" ? (payment.cashTendered ?? 0) : total;
    const order: CompletedOrder = {
      change: Math.max(0, paid - total),
      createdAt: Date.now(),
      id: draft.orderNumber,
      lines: draft.lines,
      paid,
      payment: { ...payment },
      serviceCharge: 0,
      serviceChargeRate: 0,
      subtotal,
      tax: 0,
      taxRate: 0,
      total,
    };
    this.commit(order);
    return Promise.resolve(order);
  }

  cancelDraft(orderId: string): Promise<void> {
    this.drafts.delete(orderId);
    return Promise.resolve();
  }

  listHeldDrafts(): Promise<readonly DraftOrder[]> {
    return Promise.resolve(
      [...this.drafts.values()].sort((a, b) => b.createdAt - a.createdAt)
    );
  }
}

/**
 * Active repository. Methods forward to the current binding so callers can
 * import `orderRepository` once and still pick up a bootstrap-time swap.
 */
let active: OrderRepository = new InMemoryOrderRepository();

export const orderRepository: OrderRepository = {
  commit: (order) => active.commit(order),
  get: (id) => active.get(id),
  list: () => active.list(),
  nextOrderNumber: () => active.nextOrderNumber(),
  holdDraft: (draft) => active.holdDraft(draft),
  getDraft: (orderId) => active.getDraft(orderId),
  updateDraft: (orderId, draft) => active.updateDraft(orderId, draft),
  payDraft: (orderId, lines, payment) =>
    active.payDraft(orderId, lines, payment),
  cancelDraft: (orderId) => active.cancelDraft(orderId),
  listHeldDrafts: () => active.listHeldDrafts(),
};

/** Inject a different repository implementation (e.g. a Drizzle-backed one). */
export function setOrderRepository(repo: OrderRepository): void {
  active = repo;
}
