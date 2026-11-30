import { afterEach, describe, expect, test, vi } from "vitest";

/**
 * setProductVariants ordering: a row's position in the draft list IS its
 * sort_order — reordering (or delete + recreate below another row) must
 * persist even when name and price are unchanged. Regression: unchanged
 * rows kept their old sort_order, producing ties that the display query
 * resolved by uuid.
 */

interface VariantRow {
  id: string;
  productId: string;
  merchantId: string;
  name: string;
  priceMinorUnits: number;
  sku: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  syncUpdatedAt: number;
  deletedAt: string | null;
  isSynced: boolean;
}

const store: VariantRow[] = [];
const enqueued: { rowId: string; operation: string }[] = [];

const resetStore = () => {
  store.length = 0;
  store.push(
    {
      id: "v-a",
      productId: "p-1",
      merchantId: "merchant-1",
      name: "A",
      priceMinorUnits: 100,
      sku: "sku-a",
      sortOrder: 0,
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
      syncUpdatedAt: 1,
      deletedAt: null,
      isSynced: true,
    },
    {
      id: "v-b",
      productId: "p-1",
      merchantId: "merchant-1",
      name: "B",
      priceMinorUnits: 100,
      sku: "sku-b",
      sortOrder: 1,
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
      syncUpdatedAt: 1,
      deletedAt: null,
      isSynced: true,
    }
  );
  enqueued.length = 0;
};

const col = (name: string) => ({ name });

const priceRangeRows = [
  { productId: "p-1", min: 400000, max: 500000, count: 3 },
];

vi.mock("~/db", () => ({
  TABLE: {
    productVariants: {
      id: col("id"),
      productId: col("productId"),
      deletedAt: col("deletedAt"),
      priceMinorUnits: col("priceMinorUnits"),
      merchantId: col("merchantId"),
    },
  },
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          groupBy: async () => priceRangeRows,
        }),
      }),
    }),
  },
}));

vi.mock("drizzle-orm", () => ({
  // Evaluable condition objects — the fake tx below interprets them.
  eq: (column: { name: string }, value: unknown) => ({
    __op: "eq",
    column: column.name,
    value,
  }),
  and: (...parts: unknown[]) => ({ __op: "and", parts }),
  isNull: (column: { name: string }) => ({
    __op: "isNull",
    column: column.name,
  }),
  asc: (column: { name: string }) => ({ __op: "asc", column: column.name }),
  min: (column: { name: string }) => ({ __op: "min", column: column.name }),
  max: (column: { name: string }) => ({ __op: "max", column: column.name }),
  count: () => ({ __op: "count" }),
}));

const matches = (row: VariantRow, condition: unknown): boolean => {
  if (condition == null) {
    return true;
  }
  if ((condition as { __op: string }).__op === "and") {
    return (condition as { parts: unknown[] }).parts.every((p) =>
      matches(row, p)
    );
  }
  if ((condition as { __op: string }).__op === "eq") {
    const c = condition as { column: string; value: unknown };
    return (row as unknown as Record<string, unknown>)[c.column] === c.value;
  }
  if ((condition as { __op: string }).__op === "isNull") {
    const c = condition as { column: string };
    return (row as unknown as Record<string, unknown>)[c.column] === null;
  }
  return true;
};

const mockSelect = vi.fn(() => ({
  from: () => ({
    where: async (condition: unknown) =>
      store.filter((row) => matches(row, condition)),
  }),
}));

const mockUpdate = vi.fn(() => ({
  set: (set: Partial<VariantRow>) => ({
    where: (condition: unknown) => {
      const c = condition as { column: string; value: unknown };
      const row = store.find(
        (r) => (r as unknown as Record<string, unknown>)[c.column] === c.value
      );
      Object.assign(row!, set);
      return row;
    },
  }),
}));

const mockInsert = vi.fn(() => ({
  values: (values: Partial<VariantRow>) => ({
    returning: async () => {
      // The real schema fills id/deletedAt/isSynced defaults via drizzle —
      // the fake must mirror that or the row won't match live-row queries.
      const row: VariantRow = {
        id: values.id ?? crypto.randomUUID(),
        productId: values.productId!,
        merchantId: values.merchantId!,
        name: values.name!,
        priceMinorUnits: values.priceMinorUnits!,
        sku: values.sku ?? "",
        sortOrder: values.sortOrder ?? 0,
        createdAt: values.createdAt ?? "",
        updatedAt: values.updatedAt ?? "",
        syncUpdatedAt: values.syncUpdatedAt ?? 0,
        deletedAt: values.deletedAt ?? null,
        isSynced: values.isSynced ?? false,
      };
      store.push(row);
      return [row];
    },
  }),
}));

const tx = {
  select: mockSelect,
  insert: mockInsert,
  update: mockUpdate,
};

vi.mock("~/lib/api/sync", () => ({
  getSyncClient: () => ({
    enqueueChange: vi.fn(async (_tx: unknown, change: { rowId: string; operation: string }) => {
      enqueued.push(change);
    }),
    writeTransaction: async (
      _db: unknown,
      fn: (t: unknown) => Promise<unknown>
    ) => {
      await fn(tx);
    },
  }),
}));

vi.mock("~/lib/auth/session", () => ({
  currentMerchantId: () => "merchant-1",
}));

const { setProductVariants } = await import("../product-variants");

describe("getVariantPriceRanges", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  test("groups min/max per product id", async () => {
    const { getVariantPriceRanges } = await import("../product-variants");
    const map = await getVariantPriceRanges();
    expect(map.get("p-1")).toEqual({ min: 400000, max: 500000, count: 3 });
  });
});

describe("setProductVariants ordering", () => {
  afterEach(() => {
    resetStore();
    vi.clearAllMocks();
  });

  test("reordering unchanged rows persists the new sort_order", async () => {
    resetStore();

    await setProductVariants("p-1", [
      { id: "v-b", name: "B", priceMinorUnits: 100 },
      { id: "v-a", name: "A", priceMinorUnits: 100 },
    ]);

    const b = store.find((r) => r.id === "v-b");
    const a = store.find((r) => r.id === "v-a");
    expect(b!.sortOrder).toBe(0);
    expect(a!.sortOrder).toBe(1);
  });

  test("delete + recreate below another row gets a strictly lower position", async () => {
    // The Good Day regression: Freeze(0) deleted, recreated after
    // Cappucino — the new row must land AFTER it, not tie on sort_order.
    resetStore();
    store.push({
      id: "v-f",
      productId: "p-1",
      merchantId: "merchant-1",
      name: "Freeze",
      priceMinorUnits: 100,
      sku: "sku-f",
      sortOrder: 0,
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
      syncUpdatedAt: 1,
      deletedAt: null,
      isSynced: true,
    });
    // Shift A and B by one to mirror the real 3-row history.
    store.find((r) => r.id === "v-a")!.sortOrder = 1;
    store.find((r) => r.id === "v-b")!.sortOrder = 2;

    await setProductVariants("p-1", [
      { id: "v-a", name: "A", priceMinorUnits: 100 },
      { id: "v-b", name: "B", priceMinorUnits: 100 },
      { name: "Freeze", priceMinorUnits: 100 },
    ]);

    const freeze = store.find(
      (r) => r.name === "Freeze" && r.deletedAt === null
    );
    const a = store.find((r) => r.id === "v-a");
    const b = store.find((r) => r.id === "v-b");
    const oldFreeze = store.find((r) => r.id === "v-f");
    expect(oldFreeze!.deletedAt).not.toBeNull();
    expect(a!.sortOrder).toBe(0);
    expect(b!.sortOrder).toBe(1);
    expect(freeze!.sortOrder).toBe(2);
    expect(enqueued.length).toBeGreaterThan(0);
  });
});
