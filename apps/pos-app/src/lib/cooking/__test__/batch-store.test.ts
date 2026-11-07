import * as schema from "@sync-contract/local-synced-schema";
import { beforeEach, describe, expect, test, vi } from "vitest";

// Shared state the vi.mock factories close over (hoisted together with them).
const mocks = vi.hoisted(() => {
  const enqueueChange = vi.fn();
  const createStockAdjustment = vi.fn(async () => "adj-1");
  const ensureTracked = vi.fn(async () => undefined);
  const applyStockDelta = vi.fn(async () => undefined);
  const insertedRecipe: Record<string, unknown> | null = null;
  return {
    enqueueChange,
    createStockAdjustment,
    ensureTracked,
    applyStockDelta,
    insertedRecipe,
    state: {
      ingredientRows: [] as Record<string, unknown>[],
      bomRows: [] as Record<string, unknown>[],
      costLines: [] as Record<string, unknown>[],
      stockRows: [] as Record<string, unknown>[],
      recipeRows: [] as Record<string, unknown>[],
    },
    txWrites: { inserted: null as Record<string, unknown> | null },
  };
});

vi.mock("~/db", () => {
  const TABLE = {
    ingredients: schema.ingredients,
    productIngredients: schema.productIngredients,
    goodsReceiptLines: schema.goodsReceiptLines,
    inventoryStocks: schema.inventoryStocks,
    cookingRecipes: schema.cookingRecipes,
  } as unknown as Record<string, symbol>;
  const resolveQueue = (table: unknown) => {
    for (const [name, t] of Object.entries(TABLE)) {
      if (table === t) {
        const key = {
          ingredients: "ingredientRows",
          productIngredients: "bomRows",
          goodsReceiptLines: "costLines",
          inventoryStocks: "stockRows",
          cookingRecipes: "recipeRows",
        }[name];
        return key ? mocks.state[key as keyof typeof mocks.state] : [];
      }
    }
    return [];
  };
  const tx = {
    insert: (table: unknown) => ({
      values: (values: Record<string, unknown>) => {
        if (table === TABLE.cookingRecipes) {
          mocks.txWrites.inserted = values;
          mocks.state.recipeRows = [
            ...mocks.state.recipeRows,
            { id: "cr-new", ...values },
          ];
        }
        return { returning: () => [{ id: "cr-new" }] };
      },
    }),
    update: (table: unknown) => ({
      set: (values: Record<string, unknown>) => {
        if (table === TABLE.cookingRecipes) {
          mocks.state.recipeRows = mocks.state.recipeRows.map((r) => ({
            ...r,
            ...values,
          }));
        }
        return { where: async () => undefined };
      },
    }),
  };
  const queryable = {
    select: () => ({
      // Thenable chain: await db.select().from(t) / .where() / .orderBy()
      // all resolve to the queue (shape the store layer actually uses).
      from: (table: unknown) => {
        // A REAL promise with chain methods attached — awaiting an async
        // *function* would return the function itself, not the rows.
        const base: Promise<Record<string, unknown>[]> = (async () => [
          ...resolveQueue(table),
        ])();
        return Object.assign(base, {
          where: async () => base,
          orderBy: () => base,
        });
      },
    }),
    ...tx,
  };
  return {
    db: { ...queryable, __tx: tx },
    TABLE,
  };
});

vi.mock("~/lib/api/sync", () => ({
  getSyncClient: () => ({
    enqueueChange: mocks.enqueueChange,
    writeTransaction: async (
      dbObj: unknown,
      fn: (t: unknown) => unknown
    ): Promise<unknown> => await fn((dbObj as { __tx: unknown }).__tx),
  }),
}));

vi.mock("~/lib/auth/session", () => ({
  currentOutletId: () => "outlet-1",
  currentMerchantId: () => "merchant-1",
  currentUser: () => ({ id: "staff-1" }),
}));

vi.mock("~/lib/utils", () => ({
  createLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

// createStockAdjustment's own behaviour is covered by inventory tests.
vi.mock("~/db/inventory", async (importOriginal) => {
  const actual = await importOriginal<typeof import("~/db/inventory")>();
  return {
    ...actual,
    createStockAdjustment: mocks.createStockAdjustment,
    ensureTracked: mocks.ensureTracked,
    applyStockDelta: mocks.applyStockDelta,
  };
});

beforeEach(() => {
  mocks.state.ingredientRows = [];
  mocks.state.bomRows = [];
  mocks.state.costLines = [];
  mocks.state.stockRows = [];
  mocks.state.recipeRows = [];
  mocks.txWrites.inserted = null;
  mocks.enqueueChange.mockReset();
  mocks.createStockAdjustment.mockClear();
  mocks.ensureTracked.mockClear();
  mocks.applyStockDelta.mockClear();
});

import type { CookingRecipePayload } from "../batch-store";
import {
  bumpProductStock,
  deleteCookingRecipe,
  getCookingRecipe,
  listCookingRecipes,
  loadBatchContext,
  parseCookingPayload,
  recordBatchCooked,
  saveCookingRecipe,
} from "../batch-store";

describe("loadBatchContext", () => {
  test("loads ingredients, latest costs, stocks, and product stocks", async () => {
    mocks.state.ingredientRows = [
      { id: "ing-ayam", name: "ayam", unit: "g", deletedAt: null },
      { id: "ing-gula", name: "gula pasir", unit: "g", deletedAt: null },
    ];
    mocks.state.bomRows = [
      {
        productId: "p-1",
        ingredientId: "ing-ayam",
        qtyPerUnit: 150,
        deletedAt: null,
      },
    ];
    mocks.state.costLines = [
      {
        targetId: "ing-ayam",
        unitCostMinorUnits: 40_000,
        createdAt: "2026-10-01T00:00:00Z",
        deletedAt: null,
      },
      {
        targetId: "ing-ayam",
        unitCostMinorUnits: 45_000,
        createdAt: "2026-10-20T00:00:00Z",
        deletedAt: null,
      },
      {
        targetId: "ing-gula",
        unitCostMinorUnits: null,
        createdAt: "2026-10-01T00:00:00Z",
        deletedAt: null,
      },
    ];
    mocks.state.stockRows = [
      {
        targetType: "ingredient",
        targetId: "ing-ayam",
        onHandQty: 4200,
        deletedAt: null,
      },
      {
        targetType: "product",
        targetId: "p-1",
        onHandQty: 5,
        deletedAt: null,
      },
    ];

    const ctx = await loadBatchContext(["p-1"]);

    // BOM cooking is retired — ctx always carries an empty bom.
    expect(ctx.bom).toHaveLength(0);
    expect(ctx.ingredients.map((i) => i.id)).toContain("ing-ayam");
    expect(ctx.latestCosts["ing-ayam"]).toBe(45_000); // latest wins, per-gr
    expect(ctx.latestCosts["ing-gula"]).toBeNull(); // priced line was null
    expect(ctx.stocks["ing-ayam"]).toBe(4200);
    expect(ctx.stocks["ing-gula"]).toBeUndefined();
    expect(ctx.productStocks["p-1"]).toBe(5);
  });
});

describe("parseCookingPayload", () => {
  test("new shape: extraIngredients + patokanId + productIds", () => {
    const parsed = parseCookingPayload(
      JSON.stringify({
        mode: "patokan",
        patokanId: "ing-1",
        extraIngredients: [{ ingredientId: "ing-1", qty: 2000 }],
        productIds: ["p-1", "p-2"],
      })
    );
    expect(parsed.extraIngredients).toEqual([
      { ingredientId: "ing-1", qty: 2000 },
    ]);
    expect(parsed.patokanId).toBe("ing-1");
    expect(parsed.productIds).toEqual(["p-1", "p-2"]);
  });

  test("latest cost from a Kg-registered ingredient normalizes to per-gram", async () => {
    // Nota: 1 Kg @ Rp 120.000 → basis gr: Rp 120/gr (12.000 minor).
    // (Bawang Putih case: 30 gr × Rp 120/gr = Rp 3.600, not Rp 120.000.)
    mocks.state.ingredientRows = [
      { id: "ing-bawang", name: "bawang putih", unit: "kg", deletedAt: null },
    ];
    mocks.state.costLines = [
      {
        targetId: "ing-bawang",
        unitCostMinorUnits: 12_000_000, // Rp 120.000 × 100, per Kg
        createdAt: "2026-11-01T00:00:00Z",
        deletedAt: null,
      },
    ];

    const ctx = await loadBatchContext([]);

    expect(ctx.latestCosts["ing-bawang"]).toBe(12_000); // per gr
  });

  test("payload without extraIngredients is rejected", () => {
    expect(() => parseCookingPayload(JSON.stringify({ products: [] }))).toThrow(
      "cooking: payload is not a batch plan"
    );
  });
});

describe("cooking recipe persistence", () => {
  const payload: CookingRecipePayload = {
    mode: "patokan",
    patokanId: "ing-ayam",
    portions: 1,
    extraIngredients: [{ ingredientId: "ing-gula", qty: 300 }],
    productIds: ["p-1"],
  };

  test("save inserts a synced row with JSON payload", async () => {
    const id = await saveCookingRecipe({ name: "Ayam goreng pagi", payload });
    expect(id).toBe("cr-new");
    expect(mocks.txWrites.inserted?.name).toBe("Ayam goreng pagi");
    expect(JSON.parse(mocks.txWrites.inserted?.payload as string)).toEqual(
      payload
    );
    expect(mocks.enqueueChange).toHaveBeenCalled();
  });

  test("list returns non-deleted recipes", async () => {
    expect(await listCookingRecipes()).toHaveLength(0);

    mocks.state.recipeRows = [
      {
        id: "cr-1",
        name: "A",
        payload: JSON.stringify(payload),
        deletedAt: null,
        updatedAt: "2026-11-01T00:00:00Z",
      },
    ];
    const list = await listCookingRecipes();
    expect(list).toHaveLength(1);
    expect(list[0]?.name).toBe("A");
  });

  test("get parses payload; soft-deleted rows come back null", async () => {
    expect(await getCookingRecipe("missing")).toBeNull();

    mocks.state.recipeRows = [
      {
        id: "cr-1",
        name: "A",
        payload: JSON.stringify(payload),
        deletedAt: "2026-11-01T01:00:00Z",
        updatedAt: "2026-11-01T00:00:00Z",
      },
    ];
    expect(await getCookingRecipe("cr-1")).toBeNull();

    mocks.state.recipeRows = [
      {
        id: "cr-1",
        name: "A",
        payload: JSON.stringify(payload),
        deletedAt: null,
        updatedAt: "2026-11-01T00:00:00Z",
      },
    ];
    const full = await getCookingRecipe("cr-1");
    expect(full?.payload.productIds).toEqual(["p-1"]);
    expect(full?.payload.patokanId).toBe("ing-ayam");
  });

  test("delete soft-deletes and enqueues", async () => {
    mocks.state.recipeRows = [
      { id: "cr-1", name: "A", payload: "{}", deletedAt: null, updatedAt: "x" },
    ];
    await deleteCookingRecipe("cr-1");
    expect(mocks.enqueueChange).toHaveBeenCalled();
    expect(mocks.state.recipeRows[0]?.deletedAt).not.toBeNull();
  });
});

describe("recordBatchCooked", () => {
  test("writes one dimasak adjustment per line with the note", async () => {
    const count = await recordBatchCooked(
      [
        { ingredientId: "ing-gula", qty: 300 },
        { ingredientId: "ing-teh", qty: 40 },
      ],
      "Ayam goreng pagi"
    );

    expect(count).toBe(2);
    expect(mocks.createStockAdjustment).toHaveBeenCalledTimes(2);
    expect(mocks.createStockAdjustment).toHaveBeenCalledWith({
      targetType: "ingredient",
      targetId: "ing-gula",
      qtyDelta: -300,
      reason: "dimasak",
      note: "Ayam goreng pagi",
    });
  });

  test("empty batch is a no-op", async () => {
    expect(await recordBatchCooked([], "x")).toBe(0);
    expect(mocks.createStockAdjustment).not.toHaveBeenCalled();
  });
});

describe("bumpProductStock", () => {
  test("starts tracking when untracked, then applies the delta", async () => {
    await bumpProductStock("p-1", 18);
    expect(mocks.ensureTracked).toHaveBeenCalledWith(
      expect.anything(),
      "product",
      "p-1"
    );
    expect(mocks.applyStockDelta).toHaveBeenCalledWith(
      expect.anything(),
      "product",
      "p-1",
      18
    );
  });

  test("zero delta is a no-op", async () => {
    await bumpProductStock("p-1", 0);
    expect(mocks.applyStockDelta).not.toHaveBeenCalled();
    expect(mocks.ensureTracked).not.toHaveBeenCalled();
  });
});
