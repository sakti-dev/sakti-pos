import { describe, expect, test } from "vitest";
import { computeBatchNeeds, invertAnchor } from "../compute-batch";

const ayam = { id: "ing-ayam", name: "ayam", unit: "g" };
const bawang = { id: "ing-bawang", name: "bawang putih", unit: "g" };
const gula = { id: "ing-gula", name: "gula pasir", unit: "g" };
const teh = { id: "ing-teh", name: "teh bubuk", unit: "g" };
const ingredients = [ayam, bawang, gula, teh];

describe("invertAnchor", () => {
  test("floors portions and reports the remainder", () => {
    // 2 kg ayam ÷ 150 g/porsi = 13 sisa 50 g.
    expect(invertAnchor({ qtyOnHand: 2000, qtyPerUnit: 150 })).toEqual({
      portions: 13,
      remainderQty: 50,
    });
  });

  test("exact division leaves no remainder", () => {
    expect(invertAnchor({ qtyOnHand: 1500, qtyPerUnit: 150 })).toEqual({
      portions: 10,
      remainderQty: 0,
    });
  });

  test("less than one portion yields zero portions", () => {
    expect(invertAnchor({ qtyOnHand: 100, qtyPerUnit: 150 })).toEqual({
      portions: 0,
      remainderQty: 100,
    });
  });

  test("degenerate qtyPerUnit yields zero portions", () => {
    expect(invertAnchor({ qtyOnHand: 100, qtyPerUnit: 0 })).toEqual({
      portions: 0,
      remainderQty: 100,
    });
  });
});

describe("computeBatchNeeds", () => {
  test("merges ad-hoc lines with cost and stock info", () => {
    const result = computeBatchNeeds({
      adhocLines: [
        { ingredientId: "ing-ayam", qty: 3000 },
        { ingredientId: "ing-gula", qty: 300 },
      ],
      ingredients,
      latestCosts: {
        "ing-ayam": 45_000, // per g? minor units per unit-of-measure
        "ing-bawang": null,
        "ing-gula": 1400,
        "ing-teh": null,
      },
      stocks: {
        "ing-ayam": 4200,
        "ing-bawang": 900,
        "ing-gula": 2000,
        "ing-teh": 1000,
      },
    });

    const byId = new Map(result.rows.map((r) => [r.ingredientId, r]));
    expect(byId.get("ing-ayam")?.needQty).toBe(3000);
    expect(byId.get("ing-gula")?.needQty).toBe(300);
    // Rows carry the ingredient's unit + name.
    expect(byId.get("ing-ayam")?.unit).toBe("g");
  });

  test("cost uses the latest purchase price; unpriced renders null", () => {
    const result = computeBatchNeeds({
      adhocLines: [{ ingredientId: "ing-ayam", qty: 3000 }],
      ingredients,
      latestCosts: { "ing-ayam": 45_000, "ing-bawang": null },
      stocks: {},
    });

    const byId = new Map(result.rows.map((r) => [r.ingredientId, r]));
    expect(byId.get("ing-ayam")?.costMinorUnits).toBe(3000 * 45_000);
    // Total sums priced rows only.
    expect(result.totalCostMinorUnits).toBe(3000 * 45_000);
  });

  test("shortage compares need against stock for tracked ingredients", () => {
    const result = computeBatchNeeds({
      adhocLines: [
        { ingredientId: "ing-ayam", qty: 3000 },
        { ingredientId: "ing-bawang", qty: 200 },
      ],
      ingredients,
      latestCosts: {},
      stocks: { "ing-ayam": 4200, "ing-bawang": 100 },
    });

    const byId = new Map(result.rows.map((r) => [r.ingredientId, r]));
    expect(byId.get("ing-ayam")?.shortage).toBe(false);
    expect(byId.get("ing-bawang")?.shortage).toBe(true);
    expect(byId.get("ing-bawang")?.stockQty).toBe(100);
  });

  test("untracked ingredients (e.g. air) are never short", () => {
    const result = computeBatchNeeds({
      adhocLines: [{ ingredientId: "ing-air", qty: 5000 }],
      ingredients: [...ingredients, { id: "ing-air", name: "air", unit: "ml" }],
      latestCosts: {},
      stocks: {}, // air has no stock row → untracked
    });

    const row = result.rows.find((r) => r.ingredientId === "ing-air");
    expect(row?.needQty).toBe(5000);
    expect(row?.stockQty).toBeNull();
    expect(row?.shortage).toBe(false);
  });

  test("products without BOM lines contribute only their ad-hoc lines", () => {
    const result = computeBatchNeeds({
      adhocLines: [{ ingredientId: "ing-teh", qty: 40 }],
      ingredients,
      latestCosts: {},
      stocks: {},
    });

    const byId = new Map(result.rows.map((r) => [r.ingredientId, r]));
    expect(byId.get("ing-teh")?.needQty).toBe(40);
  });
});
