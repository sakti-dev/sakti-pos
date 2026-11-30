import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  type OrderRepository,
  orderRepository,
  setOrderRepository,
} from "../order-repository";
import {
  abandonDraft,
  activeDraftId,
  activeDraftTableId,
  addCustomLine,
  addToCart,
  clearCart,
  commit,
  continueDraft,
  decrement,
  getCart,
  getPayment,
  holdDraft,
  increment,
  lastCommittedOrder,
  removeLine,
  resetSaleSession,
  setPayment,
  totals,
} from "../sale-session";
import type { CompletedOrder, Product } from "../types";

let mockChargeConfig = {
  useTax: false,
  taxPercentage: 0,
  useServiceCharge: false,
  serviceChargePercentage: 0,
};

vi.mock("~/lib/auth/session", () => ({
  outletChargeConfig: () => mockChargeConfig,
}));

// Top-level regex avoids biome's useTopLevelRegex perf lint.
const ORDER_ID_RE = /^\d{4}-\d{2}-\d{2}-\d{3}$/;
const EMPTY_SALE_RE = /empty sale/;

const product = (over: Partial<Product> = {}): Product => ({
  categoryId: "cat-1",
  id: "prod-1",
  imageAssetId: null,
  name: "Es Kopi Susu",
  price: 18_000,
  ...over,
});

// A fake repository so tests can assert the seam independently of the
// in-memory default and prove setOrderRepository wiring works.
let committed: CompletedOrder[] = [];
let fakeSeq = 0;
const fakeRepoDrafts: {
  createdAt: number;
  customerName: string | null;
  id: string;
  lines: ReturnType<typeof getCart>;
  note: string | null;
  orderNumber: string;
  tableId: string | null;
  total: number;
}[] = [];

const fakeRepo: OrderRepository = {
  commit: (order) => {
    committed.push(order);
    const i = fakeRepoDrafts.findIndex((d) => d.orderNumber === order.id);
    if (i !== -1) {
      fakeRepoDrafts.splice(i, 1);
    }
  },
  get: (id) => committed.find((o) => o.id === id),
  list: () => committed,
  nextOrderNumber: () => {
    fakeSeq += 1;
    return Promise.resolve(`2026-09-28-${String(fakeSeq).padStart(3, "0")}`);
  },
  holdDraft: (draft) => {
    const id = `draft-${fakeRepoDrafts.length + 1}`;
    fakeRepoDrafts.push({
      createdAt: Date.now(),
      customerName: draft.customerName,
      id,
      lines: [...draft.lines],
      note: draft.note,
      orderNumber: draft.orderNumber,
      tableId: draft.tableId,
      total: draft.totals.total,
    });
    return { orderId: id };
  },
  getDraft: (orderId) => fakeRepoDrafts.find((d) => d.id === orderId),
  payDraft: (orderId, lines, payment) => {
    const draft = fakeRepoDrafts.find((d) => d.id === orderId);
    if (!draft) {
      return Promise.reject(new Error(`unknown draft: ${orderId}`));
    }
    // The edited cart is the source of truth for payment.
    const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
    void draft;
    const order: CompletedOrder = {
      change: 0,
      createdAt: Date.now(),
      id: draft.orderNumber,
      lines: [...lines],
      paid: subtotal,
      payment: { ...payment },
      serviceCharge: 0,
      serviceChargeRate: 0,
      subtotal,
      tax: 0,
      taxRate: 0,
      total: subtotal,
    };
    fakeRepo.commit(order);
    return Promise.resolve(order);
  },
  updateDraft: (orderId, draft) => {
    const existing = fakeRepoDrafts.find((d) => d.id === orderId);
    if (!existing) {
      throw new Error(`unknown draft: ${orderId}`);
    }
    existing.customerName = draft.customerName;
    existing.lines = [...draft.lines];
    existing.note = draft.note;
    existing.total = draft.totals.total;
  },
  cancelDraft: (orderId) => {
    const i = fakeRepoDrafts.findIndex((d) => d.id === orderId);
    if (i !== -1) {
      fakeRepoDrafts.splice(i, 1);
    }
    return Promise.resolve();
  },
  listHeldDrafts: () => Promise.resolve(fakeRepoDrafts),
};

describe("sale session", () => {
  beforeEach(() => {
    mockChargeConfig = {
      useTax: false,
      taxPercentage: 0,
      useServiceCharge: false,
      serviceChargePercentage: 0,
    };
    resetSaleSession();
    committed = [];
    fakeRepoDrafts.length = 0;
    fakeSeq = 0;
    setOrderRepository(fakeRepo);
  });

  it("absolute-priced variant replaces the base; other deltas still add", () => {
    addToCart(product({ price: 18_000 }), "minuman", [
      {
        groupId: "g1",
        groupName: "Rasa",
        label: "Jeruk",
        optionId: "opt-jeruk",
        priceDelta: 0,
        absolutePrice: 5000,
      },
      {
        groupId: "g2",
        groupName: "Ukuran",
        label: "Besar",
        optionId: "opt-besar",
        priceDelta: 2000,
      },
    ]);
    expect(getCart()[0].price).toBe(7000); // 5000 absolute + 2000 delta
  });

  it("absolute variant alone prices the line at the override", () => {
    addToCart(product({ price: 18_000 }), "minuman", [
      {
        groupId: "g1",
        groupName: "Rasa",
        label: "Mango",
        optionId: "opt-mango",
        priceDelta: 0,
        absolutePrice: 6000,
      },
    ]);
    expect(getCart()[0].price).toBe(6000);
  });

  it("delta-only modifiers keep the legacy base + Σ deltas price", () => {
    addToCart(product({ price: 18_000 }), "minuman", [
      {
        groupId: "g1",
        groupName: "Rasa",
        label: "Leci",
        optionId: "opt-leci",
        priceDelta: 1000,
      },
    ]);
    expect(getCart()[0].price).toBe(19_000);
  });

  it("addToCart adds a new line and bumps an existing one", () => {
    addToCart(product(), "minuman");
    addToCart(product(), "minuman");
    expect(getCart()).toHaveLength(1);
    expect(getCart()[0].qty).toBe(2);
    expect(getCart()[0].price).toBe(18_000);
    expect(getCart()[0].category).toBe("Minuman");
  });

  it("addCustomLine: own line, null product, counted in totals", () => {
    addToCart(product(), "minuman");
    addCustomLine("Nasi Porsi Besar", 5000);
    // Custom lines never merge — a second one lands separately.
    addCustomLine("Nasi Porsi Besar", 5000);

    const custom = getCart().filter((l) => l.productId === null);
    expect(custom).toHaveLength(2);
    expect(custom[0].name).toBe("Nasi Porsi Besar");
    expect(custom[0].price).toBe(5000);
    expect(getCart().find((l) => l.productId === "prod-1")).toBeDefined();
    expect(totals().subtotal).toBe(18_000 + 5000 * 2);
  });

  it("commits a custom line through the repository (null productId)", async () => {
    addCustomLine("Nasi Porsi Besar", 5000);
    setPayment({ method: "cash", cashTendered: 5000 });

    const order = await commit();

    expect(committed[0].lines[0].productId).toBeNull();
    expect(committed[0].lines[0].name).toBe("Nasi Porsi Besar");
    expect(order.total).toBe(5000);
    expect(order.lines[0].productId).toBeNull();
  });

  it("holdDraft stores the tab and clears the cart", async () => {
    addToCart(product({ id: "prod-9" }), "minuman");
    const { orderId } = await holdDraft({ customerName: "Budi" });
    expect(getCart()).toHaveLength(0);
    expect(activeDraftId()).toBeUndefined();
    const draft = fakeRepoDrafts[0];
    expect(draft.id).toBe(orderId);
    expect(draft.customerName).toBe("Budi");
    expect(draft.lines).toHaveLength(1);
  });

  it("holdDraft persists the tab's table", async () => {
    addToCart(product({ id: "prod-9" }), "minuman");
    await holdDraft({ customerName: "Budi", tableId: "tbl-2" });
    expect(fakeRepoDrafts[0].tableId).toBe("tbl-2");
  });

  it("continueDraft exposes the tab's table for hold prefill", async () => {
    addToCart(product({ id: "prod-9" }), "minuman");
    const { orderId } = await holdDraft({ tableId: "tbl-2" });
    await continueDraft(orderId);
    expect(activeDraftTableId()).toBe("tbl-2");
  });

  it("re-holding a continued tab keeps its table when none is given", async () => {
    addToCart(product({ id: "prod-9" }), "minuman");
    const { orderId } = await holdDraft({ tableId: "tbl-2" });
    await continueDraft(orderId);
    // edit: add another line, hold again WITHOUT a tableId
    addToCart(product({ id: "prod-10" }), "minuman");
    await holdDraft({ customerName: "Budi" });
    const held = fakeRepoDrafts.find((d) => d.id === orderId);
    expect(held!.tableId).toBe("tbl-2");
    expect(held!.customerName).toBe("Budi");
    expect(activeDraftTableId()).toBeNull();
  });

  it("continueDraft reloads a tab into the cart as the active draft", async () => {
    addToCart(product({ id: "prod-9" }), "minuman");
    const { orderId } = await holdDraft({ customerName: "Budi" });
    expect(getCart()).toHaveLength(0);

    await continueDraft(orderId);

    expect(getCart()).toHaveLength(1);
    expect(activeDraftId()).toBe(orderId);
  });

  it("continueDraft prefills payment details from the tab's name + note", async () => {
    addToCart(product({ id: "prod-9" }), "minuman");
    const { orderId } = await holdDraft({
      customerName: "Budi",
      note: "nasi porsi besar",
    });
    await continueDraft(orderId);

    expect(getPayment().customerName).toBe("Budi");
    expect(getPayment().notes).toBe("nasi porsi besar");
  });

  it("commit on a continued draft pays it instead of creating a new order", async () => {
    addToCart(product({ id: "prod-9" }), "minuman");
    const { orderId } = await holdDraft({});
    await continueDraft(orderId);
    increment(getCart()[0].lineId); // edit: qty 1 -> 2
    setPayment({ method: "cash", cashTendered: 36_000 });

    const order = await commit();

    expect(order.id).toBe("2026-09-28-001"); // held tab's number, reused
    expect(order.total).toBe(36_000);
    // Draft consumed: paid orders exist, held list is empty.
    expect(committed).toHaveLength(1);
    expect(fakeRepoDrafts).toHaveLength(0);
    expect(activeDraftId()).toBeUndefined();
    expect(getCart()).toHaveLength(0);
  });

  it("commit falls back to a fresh sale when the held tab was cancelled from the list", async () => {
    addToCart(product({ id: "prod-9" }), "minuman");
    const { orderId } = await holdDraft({ customerName: "Budi" });
    await continueDraft(orderId);
    // Cancel happens OUTSIDE the session (transactions list path).
    await orderRepository.cancelDraft(orderId);

    await commit(); // QRIS "Sudah Dibayar" — must not dead-end

    expect(committed).toHaveLength(1);
    expect(fakeRepoDrafts).toHaveLength(0);
    expect(activeDraftId()).toBeUndefined();
    expect(getCart()).toHaveLength(0);
  });

  it("holdDraft creates a new tab when the continued tab was cancelled elsewhere", async () => {
    addToCart(product({ id: "prod-9" }), "minuman");
    const { orderId } = await holdDraft({ customerName: "Budi" });
    await continueDraft(orderId);
    await orderRepository.cancelDraft(orderId);

    const { orderId: newId } = await holdDraft({ customerName: "Budi" });

    // The real repo mints a fresh uuid; the fake reuses draft-N after a
    // cancel, so assert the session shape instead of id inequality.
    expect(activeDraftId()).toBeUndefined();
    expect(fakeRepoDrafts).toHaveLength(1);
    expect(fakeRepoDrafts[0].id).toBe(newId);
    expect(fakeRepoDrafts[0].customerName).toBe("Budi");
  });

  it("clearCart drops the held-tab session so the next sale commits fresh", async () => {
    addToCart(product({ id: "prod-9" }), "minuman");
    const { orderId } = await holdDraft({ customerName: "Budi" });
    await continueDraft(orderId);
    clearCart();
    expect(activeDraftId()).toBeUndefined();

    addToCart(product({ id: "prod-9" }), "minuman");
    const order = await commit();

    // The cart was wiped and refilled — this must be a NEW sale, never a
    // silent payDraft of the tab the user cleared away.
    expect(order.id).not.toBe(orderId);
    expect(fakeRepoDrafts).toHaveLength(1); // tab Budi still held
  });

  it("continueDraft REPLACES a live cart (reset then load the tab)", async () => {
    addToCart(product({ id: "prod-9" }), "minuman"); // live cart, no session
    const { orderId } = await holdDraft({ customerName: "Budi" });
    expect(getCart()).toHaveLength(0);

    // Cart refilled in the meantime — "Proses" from the list must still work.
    addToCart(product({ id: "prod-8" }), "makanan");
    expect(getCart()).toHaveLength(1);

    await continueDraft(orderId);

    expect(getCart()).toHaveLength(1);
    expect(getCart()[0].productId).toBe("prod-9"); // tab's items, not cart's
    expect(activeDraftId()).toBe(orderId);
  });

  it("holding an edited continued tab UPDATES it instead of forking a duplicate", async () => {
    addToCart(product({ id: "prod-9" }), "minuman");
    const { orderId } = await holdDraft({ customerName: "Budi" });
    await continueDraft(orderId);
    addToCart(
      product({ id: "prod-10", name: "Sate", price: 10_000 }),
      "makanan"
    );
    setPayment({ customerName: "Budi", notes: "nasi porsi besar" });

    const { orderId: second } = await holdDraft({
      customerName: "Budi",
      note: "nasi porsi besar",
    });

    // Same tab — no fork.
    expect(second).toBe(orderId);
    expect(fakeRepoDrafts).toHaveLength(1);
    const draft = fakeRepoDrafts[0];
    expect(draft.lines).toHaveLength(2);
    expect(draft.total).toBe(28_000);
    expect(draft.note).toBe("nasi porsi besar");
    expect(getCart()).toHaveLength(0);
    expect(activeDraftId()).toBeUndefined();
  });

  it("abandonDraft cancels the tab without touching paid orders", async () => {
    addToCart(product({ id: "prod-9" }), "minuman");
    const { orderId } = await holdDraft({});
    await abandonDraft(orderId);
    expect(fakeRepoDrafts).toHaveLength(0);
    expect(committed).toHaveLength(0);
    expect(getCart()).toHaveLength(0);
  });

  it("increment / decrement / removeLine mutate the right line", () => {
    addToCart(product({ id: "prod-1" }), "minuman");
    addToCart(product({ id: "prod-2", name: "Cappuccino" }), "minuman");
    const line1 = getCart().find((l) => l.productId === "prod-1")!;
    const line2 = getCart().find((l) => l.productId === "prod-2")!;
    increment(line1.lineId);
    expect(getCart().find((l) => l.productId === "prod-1")?.qty).toBe(2);
    decrement(line1.lineId);
    expect(getCart().find((l) => l.productId === "prod-1")?.qty).toBe(1);
    removeLine(line2.lineId);
    expect(getCart().find((l) => l.productId === "prod-2")).toBeUndefined();
  });

  it("same product with different modifiers lands on separate lines", () => {
    const mods = (delta: number) => [
      {
        groupId: "g1",
        groupName: "Size",
        label: "Large",
        optionId: `opt-${delta}`,
        priceDelta: delta,
      },
    ];
    addToCart(product(), "minuman", mods(5000));
    addToCart(product(), "minuman", mods(5000));
    addToCart(product(), "minuman", mods(0));
    expect(getCart()).toHaveLength(2);
    expect(getCart().find((l) => l.price === 23_000)?.qty).toBe(2); // 18k base + 5k
    expect(getCart().find((l) => l.price === 18_000)?.qty).toBe(1);
  });

  it("decrement removes a line when it reaches zero", () => {
    addToCart(product(), "minuman");
    decrement(getCart()[0].lineId);
    expect(getCart()).toHaveLength(0);
  });

  it("totals add no charges when the outlet config is off", () => {
    addToCart(product({ id: "prod-1", price: 100_000 }), "minuman");
    addToCart(product({ id: "prod-2", name: "X", price: 50_000 }), "minuman");
    const t = totals();
    expect(t.subtotal).toBe(150_000);
    expect(t.tax).toBe(0);
    expect(t.serviceCharge).toBe(0);
    expect(t.total).toBe(150_000);
  });

  it("totals apply configured tax and service charge on the subtotal", () => {
    mockChargeConfig = {
      useTax: true,
      taxPercentage: 10,
      useServiceCharge: true,
      serviceChargePercentage: 5,
    };
    addToCart(product({ id: "prod-1", price: 100_000 }), "minuman");
    addToCart(product({ id: "prod-2", name: "X", price: 50_000 }), "minuman");
    const t = totals();
    expect(t.subtotal).toBe(150_000);
    expect(t.serviceCharge).toBe(7500); // 5% of subtotal
    expect(t.tax).toBe(15_000); // 10% of subtotal, not compounding
    expect(t.total).toBe(172_500);
    expect(t.taxRate).toBe(0.1);
    expect(t.serviceChargeRate).toBe(0.05);
  });

  it("totals round per charge and disable zeroes the rate", () => {
    mockChargeConfig = {
      useTax: true,
      taxPercentage: 11,
      useServiceCharge: false,
      serviceChargePercentage: 5, // ignored while disabled
    };
    addToCart(product({ id: "prod-1", price: 99_999 }), "minuman");
    const t = totals();
    expect(t.tax).toBe(11_000); // Math.round(99999 * 0.11)
    expect(t.serviceCharge).toBe(0);
    expect(t.total).toBe(110_999);
  });

  it("commit persists through the repository, clears the cart, and stashes lastOrder", async () => {
    addToCart(product({ id: "prod-1", price: 100_000 }), "minuman");
    addToCart(product({ id: "prod-1", price: 100_000 }), "minuman");
    setPayment({ method: "cash", cashTendered: 250_000 });

    const order = await commit();

    expect(order.lines).toHaveLength(1);
    expect(order.lines[0].qty).toBe(2);
    expect(order.total).toBe(200_000); // no charges configured
    expect(order.paid).toBe(250_000);
    expect(order.change).toBe(50_000); // 250k - 200k, no charges
    expect(order.id).toMatch(ORDER_ID_RE);
    expect(getCart()).toHaveLength(0); // cleared
    expect(getPayment().method).toBe("cash"); // reset to default
    expect(committed).toContain(order); // went through the seam
    expect(lastCommittedOrder()).toBe(order); // available for the receipt
  });

  it("commit for a QRIS Statis method pays exactly the total", async () => {
    addToCart(product({ id: "prod-1", price: 100_000 }), "minuman");
    setPayment({ method: "qris_static" });
    const order = await commit();
    expect(order.paid).toBe(order.total);
    expect(order.change).toBe(0);
    expect(order.payment.method).toBe("qris_static");
  });

  it("commit for a QRIS method pays exactly the total", async () => {
    addToCart(product({ id: "prod-1", price: 100_000 }), "minuman");
    setPayment({ method: "qris_static" });
    const order = await commit();
    expect(order.paid).toBe(order.total);
    expect(order.change).toBe(0);
    expect(order.payment.method).toBe("qris_static");
  });

  it("commit throws on an empty cart", async () => {
    await expect(commit()).rejects.toThrow(EMPTY_SALE_RE);
  });

  it("canConfirm-equivalent guard: cash must cover the total", async () => {
    addToCart(product({ id: "prod-1", price: 100_000 }), "minuman");
    setPayment({ method: "cash", cashTendered: 50_000 });
    const order = await commit(); // caller guards before commit; commit trusts
    expect(order.paid).toBe(50_000);
    expect(order.change).toBe(0); // clamped, never negative
  });

  it("clearCart resets both cart and payment", () => {
    addToCart(product(), "minuman");
    setPayment({ method: "qris_static", customerName: "Budi" });
    clearCart();
    expect(getCart()).toHaveLength(0);
    expect(getPayment().customerName).toBeUndefined();
    expect(getPayment().method).toBe("cash");
  });

  it("orderRepository.get retrieves a committed order by id", async () => {
    addToCart(product(), "minuman");
    setPayment({ method: "cash", cashTendered: 20_000 });
    const order = await commit();
    expect((await orderRepository.get(order.id))?.id).toBe(order.id);
    expect(await orderRepository.get("nope")).toBeUndefined();
  });
});
