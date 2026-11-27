import { describe, expect, test, vi } from "vitest";

vi.mock("../../db", () => {
  const upsertRow = vi.fn();
  return {
    resetDb: () => undefined,
    db: {
      insert: vi.fn(() => ({
        values: vi.fn(() => ({
          onConflictDoUpdate: vi.fn((arg: unknown) => {
            upsertRow(arg);
          }),
        })),
      })),
      update: vi.fn(() => ({
        set: vi.fn(() => ({
          where: vi.fn(async () => undefined),
        })),
      })),
      __upserts: upsertRow,
    },
  };
});
vi.mock("cloudflare:workers", () => ({ env: {} }));

const { repository } = await import("../service");
const upserts = (
  (await import("../../db")).db as unknown as {
    __upserts: ReturnType<typeof vi.fn>;
  }
).__upserts;

const SYNC_AT = "2026-11-02T00:00:00.000Z";
const baseCookingRow = {
  id: "cr-1",
  merchantId: "m-1",
  name: "Ayam goreng pagi",
  payload: JSON.stringify({
    products: [],
    extraIngredients: [{ ingredientId: "ing-2", qty: 500 }],
    productIds: ["p-1"],
  }),
  createdAt: SYNC_AT,
};

const push = (table: string, rows: unknown[]) =>
  repository.applyPushChanges({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- shape mirrors the wire contract
    scopeId: "m-1",
    syncUpdatedAt: Date.parse(SYNC_AT),
    changes: [{ table, changedRows: rows, deletedIds: [] } as any],
  });

describe("cooking_recipes sync", () => {
  test("registry includes cooking_recipes in contract order", () => {
    expect(repository.tableNames).toContain("cooking_recipes");
    expect(repository.tableNames.indexOf("cooking_recipes")).toBeLessThan(
      repository.tableNames.indexOf("product_ingredients")
    );
  });

  test("valid batch plan upserts with name + payload", async () => {
    await push("cooking_recipes", [baseCookingRow]);
    expect(upserts).toHaveBeenCalledTimes(1);
  });

  test("non-JSON payload is rejected", async () => {
    upserts.mockClear();
    await expect(
      push("cooking_recipes", [{ ...baseCookingRow, payload: "not-json" }])
    ).rejects.toThrow();
    expect(upserts).not.toHaveBeenCalled();
  });

  test("payload without products array is rejected", async () => {
    upserts.mockClear();
    await expect(
      push("cooking_recipes", [
        { ...baseCookingRow, payload: JSON.stringify({ products: 3 }) },
      ])
    ).rejects.toThrow("batch plan");
    expect(upserts).not.toHaveBeenCalled();
  });

  test("missing name is rejected", async () => {
    upserts.mockClear();
    const { name: _name, ...noName } = baseCookingRow;
    await expect(push("cooking_recipes", [noName])).rejects.toThrow(
      "cooking_recipes.name"
    );
    expect(upserts).not.toHaveBeenCalled();
  });
});

describe("stock_adjustments dimasak reason", () => {
  const baseAdj = {
    id: "sa-1",
    outletId: "out-1",
    staffId: "st-1",
    targetType: "ingredient",
    targetId: "ing-2",
    qtyDelta: -500,
    createdAt: SYNC_AT,
  };

  test("dimasak is accepted", async () => {
    upserts.mockClear();
    await push("stock_adjustments", [{ ...baseAdj, reason: "dimasak" }]);
    expect(upserts).toHaveBeenCalledTimes(1);
  });

  test("unknown reasons are rejected", async () => {
    upserts.mockClear();
    await expect(
      push("stock_adjustments", [{ ...baseAdj, reason: "dijual" }])
    ).rejects.toThrow("reason");
    expect(upserts).not.toHaveBeenCalled();
  });
});
