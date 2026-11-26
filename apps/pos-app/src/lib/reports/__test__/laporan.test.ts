import {
  categories,
  goodsReceiptLines,
  goodsReceipts,
  orderItems,
  orders,
  productIngredients,
  products,
  walletTransactions,
} from "@sync-contract/local-synced-schema";
import { afterEach, describe, expect, test, vi } from "vitest";

/**
 * Laporan query unit tests. The db is a baresync/tauri drizzle proxy (not
 * available under vitest), so — like the other db tests — we stub the
 * select builder with per-table row queues and assert on the aggregation
 * logic over those rows. The builder chain used by laporan.ts is:
 *   db.select(fields?).from(t).where(and(...))
 * (aggregation happens in JS after the fetch).
 */
const mockSelect = vi.fn();

vi.mock("~/db", () => ({
  TABLE: {
    categories,
    goodsReceiptLines,
    goodsReceipts,
    orderItems,
    orders,
    productIngredients,
    products,
    walletTransactions,
  },
  db: { select: mockSelect },
}));

vi.mock("~/lib/auth/session", () => ({
  currentOutletId: () => "outlet-1",
}));

vi.mock("~/lib/utils", () => ({
  createLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

const {
  getCategoryBreakdown,
  getDailyOmzet,
  getDayOfWeekSales,
  getHourlyOmzet,
  getCashExpenses,
  getManagedCost,
  getPurchasesTotal,
  getSalesSummary,
  getTopItemsByCategory,
  getTopItemsTable,
} = await import("../laporan");

/* Row queues per table — tests fill them before each case. The queries
 * pre-filter in SQL; these queues represent what the DB returned. */
let orderRows: Record<string, unknown>[] = [];
let itemRows: Record<string, unknown>[] = [];
let productRows: Record<string, unknown>[] = [];
let categoryRows: Record<string, unknown>[] = [];
let recipeRows: Record<string, unknown>[] = [];
let receiptLineRows: Record<string, unknown>[] = [];
let receiptRows: Record<string, unknown>[] = [];
let walletTxRows: Record<string, unknown>[] = [];

mockSelect.mockImplementation((_fields?: unknown) => ({
  from: (table: unknown) => ({
    where: () => {
      const rowsByTable = new Map<unknown, unknown[]>([
        [orders, orderRows],
        [orderItems, itemRows],
        [products, productRows],
        [categories, categoryRows],
        [productIngredients, recipeRows],
        [goodsReceiptLines, receiptLineRows],
        [goodsReceipts, receiptRows],
        [walletTransactions, walletTxRows],
      ]);
      const rows = rowsByTable.get(table) ?? [];
      return Object.assign(Promise.resolve(rows), {
        orderBy: () => Promise.resolve(rows),
        limit: () => Promise.resolve(rows),
      });
    },
    orderBy: () => ({
      limit: () => Promise.resolve([]),
    }),
  }),
}));

afterEach(() => {
  orderRows = [];
  itemRows = [];
  productRows = [];
  categoryRows = [];
  recipeRows = [];
  receiptLineRows = [];
  receiptRows = [];
  walletTxRows = [];
});

const completed = (
  overrides: Partial<Record<string, unknown>> = {}
): Record<string, unknown> => ({
  id: "o-1",
  outletId: "outlet-1",
  orderNumber: "20261030-001",
  totalMinorUnits: 50_000,
  paymentMethod: "cash",
  status: "completed",
  deletedAt: null,
  createdAt: "2026-10-30T04:00:00.000Z",
  ...overrides,
});

const item = (
  overrides: Partial<Record<string, unknown>> = {}
): Record<string, unknown> => ({
  id: "i-1",
  orderId: "o-1",
  outletId: "outlet-1",
  productId: "p-1",
  productName: "Kopi Susu",
  quantity: 2,
  unitPriceMinorUnits: 25_000,
  subtotalMinorUnits: 50_000,
  deletedAt: null,
  ...overrides,
});

const TODAY = {
  from: "2026-10-30T00:00:00.000+07:00",
  to: "2026-10-31T00:00:00.000+07:00",
};

describe("getSalesSummary", () => {
  test("gross = pre-discount item value; net = subtotals; discounts = difference", async () => {
    orderRows = [completed({ totalMinorUnits: 48_000 })];
    itemRows = [
      // 2 × 25.000 with original 30.000 → gross 60.000, net 50.000, disc 10.000
      item({
        originalPriceMinorUnits: 30_000,
        subtotalMinorUnits: 50_000,
        unitPriceMinorUnits: 25_000,
      }),
    ];

    const s = await getSalesSummary(TODAY);
    expect(s.grossMinorUnits).toBe(60_000);
    expect(s.netMinorUnits).toBe(50_000);
    expect(s.discountsMinorUnits).toBe(10_000);
    expect(s.transactions).toBe(1);
    expect(s.avgNetMinorUnits).toBe(50_000);
  });

  test("no originalPrice → gross equals net (no discount)", async () => {
    orderRows = [completed()];
    itemRows = [item()];

    const s = await getSalesSummary(TODAY);
    expect(s.grossMinorUnits).toBe(50_000);
    expect(s.netMinorUnits).toBe(50_000);
    expect(s.discountsMinorUnits).toBe(0);
  });

  test("byMethod splits net sales per payment method", async () => {
    orderRows = [
      completed({ id: "o-1", totalMinorUnits: 50_000, paymentMethod: "cash" }),
      completed({
        id: "o-2",
        totalMinorUnits: 30_000,
        paymentMethod: "qris",
      }),
    ];
    itemRows = [
      item({ orderId: "o-1" }),
      item({ id: "i-2", orderId: "o-2", subtotalMinorUnits: 30_000 }),
    ];

    const s = await getSalesSummary(TODAY);
    expect(s.byMethod.cash).toBe(50_000);
    expect(s.byMethod.qris).toBe(30_000);
  });

  test("preparing orders count as revenue (paid at commit)", async () => {
    orderRows = [
      completed(),
      completed({
        id: "o-2",
        status: "preparing",
        orderNumber: "20261030-002",
      }),
    ];
    itemRows = [item(), item({ id: "i-2", orderId: "o-2" })];

    const s = await getSalesSummary(TODAY);
    expect(s.netMinorUnits).toBe(100_000);
    expect(s.transactions).toBe(2);
  });

  test("excludes cancelled and soft-deleted orders from all totals", async () => {
    orderRows = [
      completed(),
      completed({ id: "o-2", status: "cancelled" }),
      completed({ id: "o-3", deletedAt: "2026-10-30T05:00:00.000Z" }),
    ];
    itemRows = [item()];

    const s = await getSalesSummary(TODAY);
    expect(s.netMinorUnits).toBe(50_000);
    expect(s.transactions).toBe(1);
  });

  test("empty period yields zeros (no NaN, no divide hazards)", async () => {
    orderRows = [];
    itemRows = [];

    const s = await getSalesSummary(TODAY);
    expect(s.grossMinorUnits).toBe(0);
    expect(s.netMinorUnits).toBe(0);
    expect(s.avgNetMinorUnits).toBe(0);
    expect(s.transactions).toBe(0);
  });
});

describe("getHourlyOmzet", () => {
  test("returns 24 buckets with local-hour placement and zero fill", async () => {
    // 30 Oct 04:00Z = 11:00 WIB → hour 11.
    orderRows = [
      completed({ totalMinorUnits: 20_000 }),
      completed({
        id: "o-2",
        createdAt: "2026-10-30T06:00:00.000Z",
        totalMinorUnits: 30_000,
      }),
    ];

    const hours = await getHourlyOmzet({
      from: "2026-10-30T00:00:00.000+07:00",
      to: "2026-10-31T00:00:00.000+07:00",
    });
    expect(hours).toHaveLength(24);
    expect(hours.find((h) => h.hour === 11)?.omzetMinorUnits).toBe(20_000);
    expect(hours.find((h) => h.hour === 13)?.omzetMinorUnits).toBe(30_000);
    expect(hours.find((h) => h.hour === 5)?.omzetMinorUnits).toBe(0);
  });
});

describe("getDailyOmzet", () => {
  test("buckets omzet per local business day over the period", async () => {
    // 30 Oct 04:00Z = 11:00 WIB (Asia/Jakarta) → bucket 2026-10-30.
    orderRows = [
      completed({ totalMinorUnits: 20_000 }),
      completed({
        id: "o-2",
        createdAt: "2026-10-28T10:00:00.000Z",
        totalMinorUnits: 12_000,
      }),
    ];

    const days = await getDailyOmzet({
      from: "2026-10-28T00:00:00.000+07:00",
      to: "2026-10-31T00:00:00.000+07:00",
    });
    const labels = days.map((d) => d.label);
    expect(labels).toContain("2026-10-28");
    expect(labels).toContain("2026-10-30");
    const d28 = days.find((d) => d.label === "2026-10-28");
    const d30 = days.find((d) => d.label === "2026-10-30");
    expect(d28?.omzetMinorUnits).toBe(12_000);
    expect(d30?.omzetMinorUnits).toBe(20_000);
  });

  test("cancelled orders do not contribute to any day bucket", async () => {
    orderRows = [completed({ status: "cancelled", totalMinorUnits: 99_000 })];

    const days = await getDailyOmzet({
      from: "2026-10-30T00:00:00.000+07:00",
      to: "2026-10-31T00:00:00.000+07:00",
    });
    expect(days.every((d) => d.omzetMinorUnits === 0)).toBe(true);
  });
});

describe("getDayOfWeekSales", () => {
  test("aggregates Monday→Sunday, zero-filled", async () => {
    // 2026-10-26 is a Monday; 2026-10-30 is a Friday.
    orderRows = [
      completed({
        id: "o-1",
        createdAt: "2026-10-26T04:00:00.000Z",
        totalMinorUnits: 10_000,
      }),
      completed({
        id: "o-2",
        createdAt: "2026-10-26T08:00:00.000Z",
        totalMinorUnits: 5000,
      }),
      completed({
        id: "o-3",
        createdAt: "2026-10-30T04:00:00.000Z",
        totalMinorUnits: 20_000,
      }),
    ];

    const dows = await getDayOfWeekSales({
      from: "2026-10-26T00:00:00.000+07:00",
      to: "2026-11-01T00:00:00.000+07:00",
    });
    expect(dows).toHaveLength(7);
    expect(dows[0]).toEqual({ dow: 0, omzetMinorUnits: 15_000 }); // Mon
    expect(dows[4]).toEqual({ dow: 4, omzetMinorUnits: 20_000 }); // Fri
    expect(dows[6]?.omzetMinorUnits).toBe(0); // Sun
  });
});

describe("getCategoryBreakdown", () => {
  test("groups quantity and sales by product category", async () => {
    orderRows = [completed()];
    itemRows = [
      item({ productId: "p-1", quantity: 2, subtotalMinorUnits: 50_000 }),
      item({
        id: "i-2",
        orderId: "o-1",
        productId: "p-2",
        productName: "Matcha",
        quantity: 1,
        subtotalMinorUnits: 30_000,
      }),
      item({
        id: "i-3",
        orderId: "o-1",
        productId: null,
        productName: "Manual item",
        quantity: 1,
        subtotalMinorUnits: 10_000,
      }),
    ];
    productRows = [
      { id: "p-1", categoryId: "c-1" },
      { id: "p-2", categoryId: "c-2" },
    ];
    categoryRows = [
      { id: "c-1", name: "Coffee" },
      { id: "c-2", name: "Cake" },
    ];

    const breakdown = await getCategoryBreakdown(TODAY);
    const byName = new Map(breakdown.map((c) => [c.name, c]));
    expect(byName.get("Coffee")?.quantity).toBe(2);
    expect(byName.get("Coffee")?.salesMinorUnits).toBe(50_000);
    expect(byName.get("Cake")?.quantity).toBe(1);
    expect(byName.get("Tanpa kategori")?.quantity).toBe(1);
    // Sorted by sales desc.
    expect(breakdown[0]?.name).toBe("Coffee");
  });
});

describe("getTopItemsByCategory", () => {
  test("top items per category by quantity, capped", async () => {
    orderRows = [completed()];
    itemRows = [
      item({ productId: "p-1", quantity: 2, subtotalMinorUnits: 50_000 }),
      item({
        id: "i-2",
        productId: "p-2",
        productName: "Espresso",
        quantity: 4,
        subtotalMinorUnits: 40_000,
      }),
      item({
        id: "i-3",
        productId: "p-3",
        productName: "Croissant",
        quantity: 3,
        subtotalMinorUnits: 45_000,
      }),
    ];
    productRows = [
      { id: "p-1", categoryId: "c-1" },
      { id: "p-2", categoryId: "c-1" },
      { id: "p-3", categoryId: "c-2" },
    ];
    categoryRows = [
      { id: "c-1", name: "Coffee" },
      { id: "c-2", name: "Bakery" },
    ];

    const groups = await getTopItemsByCategory(TODAY, 1);
    const coffee = groups.find((g) => g.categoryName === "Coffee");
    expect(coffee?.items).toHaveLength(1);
    // Espresso outsells Kopi Susu on quantity.
    expect(coffee?.items[0]?.productName).toBe("Espresso");
    expect(
      groups.find((g) => g.categoryName === "Bakery")?.items[0]?.productName
    ).toBe("Croissant");
  });
});

describe("getTopItemsTable", () => {
  test("per-item gross/net/discount/quantity, sorted by net desc", async () => {
    itemRows = [
      item({
        productId: "p-1",
        quantity: 2,
        unitPriceMinorUnits: 25_000,
        originalPriceMinorUnits: 30_000,
        subtotalMinorUnits: 50_000,
      }),
      item({
        id: "i-2",
        productId: "p-2",
        productName: "Matcha",
        quantity: 1,
        subtotalMinorUnits: 80_000,
      }),
    ];
    orderRows = [completed()];

    const table = await getTopItemsTable(TODAY);
    expect(table[0]?.productName).toBe("Matcha"); // 80.000 net > 50.000
    const kopi = table.find((r) => r.productName === "Kopi Susu");
    expect(kopi?.quantity).toBe(2);
    expect(kopi?.grossMinorUnits).toBe(60_000);
    expect(kopi?.netMinorUnits).toBe(50_000);
    expect(kopi?.discountsMinorUnits).toBe(10_000);
  });
});

describe("getPurchasesTotal", () => {
  test("sums qty × unit cost for receipts received in the period", async () => {
    receiptRows = [
      { id: "gr-1", receivedAt: "2026-10-30T02:00:00.000Z" },
      { id: "gr-2", receivedAt: "2026-10-15T02:00:00.000Z" },
      { id: "gr-3", receivedAt: "2026-11-20T02:00:00.000Z" }, // outside
    ];
    receiptLineRows = [
      { goodsReceiptId: "gr-1", receivedQty: 2, unitCostMinorUnits: 25_000 },
      { goodsReceiptId: "gr-1", receivedQty: 1, unitCostMinorUnits: 10_000 },
      { goodsReceiptId: "gr-2", receivedQty: 5, unitCostMinorUnits: 2000 },
      { goodsReceiptId: "gr-3", receivedQty: 9, unitCostMinorUnits: 9000 },
      { goodsReceiptId: "gr-1", receivedQty: 3, unitCostMinorUnits: null }, // no cost
    ];

    const { spendMinorUnits } = await getPurchasesTotal({
      from: "2026-10-01T00:00:00.000Z",
      to: "2026-11-01T00:00:00.000Z",
    });
    // gr-1: 2×25.000 + 1×10.000 = 60.000; gr-2: 5×2.000 = 10.000.
    expect(spendMinorUnits).toBe(70_000);
  });

  test("empty receipts yield zero", async () => {
    receiptRows = [];
    receiptLineRows = [];

    const { spendMinorUnits } = await getPurchasesTotal(TODAY);
    expect(spendMinorUnits).toBe(0);
  });
});

describe("getManagedCost", () => {
  test("recipe cost = Σ qtyPerUnit × last ingredient purchase price × qty sold", async () => {
    orderRows = [completed({ totalMinorUnits: 50_000 })];
    itemRows = [
      item({ productId: "p-1", quantity: 2, subtotalMinorUnits: 50_000 }),
    ];
    recipeRows = [
      { productId: "p-1", ingredientId: "ing-1", qtyPerUnit: 0.2 }, // 0.2 kg × 2
      { productId: "p-1", ingredientId: "ing-2", qtyPerUnit: 1 }, // 1 pcs × 2
    ];
    // Ing-1 bought twice: latest (Oct 29) wins at 20.000/kg.
    receiptLineRows = [
      {
        goodsReceiptId: "gr-1",
        targetId: "ing-1",
        receivedQty: 5,
        unitCostMinorUnits: 15_000,
        createdAt: "2026-10-20T00:00:00.000Z",
      },
      {
        goodsReceiptId: "gr-2",
        targetId: "ing-1",
        receivedQty: 5,
        unitCostMinorUnits: 20_000,
        createdAt: "2026-10-29T00:00:00.000Z",
      },
      {
        goodsReceiptId: "gr-1",
        targetId: "ing-2",
        receivedQty: 10,
        unitCostMinorUnits: 2500,
        createdAt: "2026-10-20T00:00:00.000Z",
      },
    ];
    receiptRows = [
      { id: "gr-1", receivedAt: "2026-10-20T00:00:00.000Z" },
      { id: "gr-2", receivedAt: "2026-10-29T00:00:00.000Z" },
    ];

    const { costMinorUnits, coveredNetMinorUnits } =
      await getManagedCost(TODAY);
    // 0.2 × 20.000 × 2 + 1 × 2.500 × 2 = 8.000 + 5.000 = 13.000.
    expect(costMinorUnits).toBe(13_000);
    // The whole item's net sales is covered (recipe complete).
    expect(coveredNetMinorUnits).toBe(50_000);
  });

  test("items without recipe are uncovered (excluded from cost + coverage)", async () => {
    orderRows = [completed()];
    itemRows = [
      item({ productId: "p-1", subtotalMinorUnits: 50_000 }),
      item({
        id: "i-2",
        productId: null,
        productName: "Sayur Bayam",
        quantity: 1,
        subtotalMinorUnits: 20_000,
      }),
    ];
    recipeRows = [];
    receiptLineRows = [];
    receiptRows = [];

    const { costMinorUnits, coveredNetMinorUnits } =
      await getManagedCost(TODAY);
    expect(costMinorUnits).toBe(0);
    expect(coveredNetMinorUnits).toBe(0);
  });

  test("partial recipe (missing ingredient cost) → item still counted, cost uses known lines", async () => {
    orderRows = [completed()];
    itemRows = [
      item({ productId: "p-1", quantity: 2, subtotalMinorUnits: 50_000 }),
    ];
    recipeRows = [
      { productId: "p-1", ingredientId: "ing-1", qtyPerUnit: 0.2 },
      { productId: "p-1", ingredientId: "ing-unknown", qtyPerUnit: 1 }, // never purchased
    ];
    receiptLineRows = [
      {
        goodsReceiptId: "gr-1",
        targetId: "ing-1",
        receivedQty: 5,
        unitCostMinorUnits: 20_000,
        createdAt: "2026-10-20T00:00:00.000Z",
      },
    ];
    receiptRows = [{ id: "gr-1", receivedAt: "2026-10-20T00:00:00.000Z" }];

    const { costMinorUnits, coveredNetMinorUnits } =
      await getManagedCost(TODAY);
    // Only the known ingredient: 0.2 × 20.000 × 2 = 8.000 (under-counted, honestly).
    expect(costMinorUnits).toBe(8000);
    expect(coveredNetMinorUnits).toBe(50_000);
  });
});

describe("getCashExpenses", () => {
  test("sums manual cash-out movements in the period, by category", async () => {
    walletTxRows = [
      {
        type: "cash_out",
        amountMinorUnits: 1_200_000,
        category: "supplier",
        deletedAt: null,
        createdAt: "2026-10-30T02:00:00.000Z",
      },
      {
        type: "cash_out",
        amountMinorUnits: 300_000,
        category: "operasional",
        deletedAt: null,
        createdAt: "2026-10-30T03:00:00.000Z",
      },
      {
        type: "cash_out",
        amountMinorUnits: 500_000,
        category: "supplier",
        deletedAt: null,
        createdAt: "2026-10-28T03:00:00.000Z",
      },
      // Outside the window.
      {
        type: "cash_out",
        amountMinorUnits: 999_000,
        category: "supplier",
        deletedAt: null,
        createdAt: "2026-11-15T03:00:00.000Z",
      },
      // Not an expense.
      {
        type: "cash_in",
        amountMinorUnits: 700_000,
        deletedAt: null,
        createdAt: "2026-10-30T03:00:00.000Z",
      },
      {
        type: "sale",
        amountMinorUnits: 800_000,
        deletedAt: null,
        createdAt: "2026-10-30T03:00:00.000Z",
      },
    ];

    const { totalMinorUnits, byCategory } = await getCashExpenses(TODAY);
    // The Oct-28 movement is outside the "today" window.
    expect(totalMinorUnits).toBe(1_500_000);
    expect(byCategory.supplier).toBe(1_200_000);
    expect(byCategory.operasional).toBe(300_000);
    expect(byCategory.cash_in).toBeUndefined();
  });

  test("soft-deleted movements are excluded", async () => {
    walletTxRows = [
      {
        type: "cash_out",
        amountMinorUnits: 100_000,
        category: "operasional",
        deletedAt: "2026-10-30T04:00:00.000Z",
        createdAt: "2026-10-30T02:00:00.000Z",
      },
    ];

    const { totalMinorUnits } = await getCashExpenses(TODAY);
    expect(totalMinorUnits).toBe(0);
  });

  test("uncategorised movements land under lainnya", async () => {
    walletTxRows = [
      {
        type: "cash_out",
        amountMinorUnits: 25_000,
        category: null,
        deletedAt: null,
        createdAt: "2026-10-30T02:00:00.000Z",
      },
    ];

    const { byCategory } = await getCashExpenses(TODAY);
    expect(byCategory.lainnya).toBe(25_000);
  });
});
