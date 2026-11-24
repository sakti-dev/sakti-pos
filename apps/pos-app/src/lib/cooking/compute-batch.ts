/**
 * Pure batch math for the cooking-recipe calculator.
 *
 * Everything here takes plain data (already fetched) — no drizzle, no sync —
 * so the kitchen math is unit-testable and reusable by the page, the saved
 * recipes payload, and the deduction flow.
 */

/** Ad-hoc ingredient line entered as a batch total (no recipe behind it). */
export interface AdhocLine {
  /** Preferred display unit for this line (UI label preference). */
  readonly displayUnit?: string;
  readonly ingredientId: string;
  /** Optional prep note — ingredient names are generic ("Bawang Putih"),
      the note carries the specifics ("dihaluskan", "dicincang"). */
  readonly note?: string;
  /** Quantity in BASE units (g/ml/pcs). */
  readonly qty: number;
}

export interface IngredientRef {
  readonly id: string;
  readonly name: string;
  readonly unit: string;
}

export interface BatchNeedRow {
  readonly costMinorUnits: number | null;
  readonly ingredientId: string;
  readonly name: string;
  readonly needQty: number;
  readonly shortage: boolean;
  /** On-hand qty; null = untracked (e.g. air) — never short, never deducted. */
  readonly stockQty: number | null;
  readonly unit: string;
  /** Latest purchase price per unit-of-measure, minor units; null = unpriced. */
  readonly unitCostMinorUnits: number | null;
}

export interface BatchNeeds {
  /** Sorted by ingredient name for stable rendering. */
  readonly rows: readonly BatchNeedRow[];
  /** Σ of priced rows only — unpriced ingredients contribute nothing. */
  readonly totalCostMinorUnits: number;
}

export function invertAnchor({
  qtyOnHand,
  qtyPerUnit,
}: {
  readonly qtyOnHand: number;
  readonly qtyPerUnit: number;
}): { readonly portions: number; readonly remainderQty: number } {
  if (qtyPerUnit <= 0) {
    return { portions: 0, remainderQty: qtyOnHand };
  }
  const portions = Math.floor(qtyOnHand / qtyPerUnit);
  const remainderQty = qtyOnHand - portions * qtyPerUnit;
  return { portions, remainderQty };
}

export function computeBatchNeeds({
  adhocLines,
  ingredients,
  latestCosts,
  stocks,
}: {
  readonly adhocLines: readonly AdhocLine[];
  readonly ingredients: readonly IngredientRef[];
  /** ingredientId → latest unit cost (minor units) or null when unpriced. */
  readonly latestCosts: Readonly<Record<string, number | null>>;
  /** ingredientId → on-hand qty (missing = 0). */
  readonly stocks: Readonly<Record<string, number>>;
}): BatchNeeds {
  const needById = new Map<string, number>();
  const bump = (ingredientId: string, qty: number) => {
    needById.set(ingredientId, (needById.get(ingredientId) ?? 0) + qty);
  };

  for (const line of adhocLines) {
    bump(line.ingredientId, line.qty);
  }

  const byId = new Map(ingredients.map((i) => [i.id, i]));
  const rows: BatchNeedRow[] = [];
  let total = 0;
  for (const [ingredientId, needQty] of needById) {
    const ingredient =
      byId.get(ingredientId) ??
      ({
        id: ingredientId,
        name: ingredientId,
        unit: "",
      } satisfies IngredientRef);
    const unitCost = latestCosts[ingredientId] ?? null;
    const costMinorUnits =
      unitCost === null ? null : Math.round(needQty * unitCost);
    if (costMinorUnits !== null) {
      total += costMinorUnits;
    }
    const tracked = ingredientId in stocks;
    const stockQty = tracked ? (stocks[ingredientId] ?? 0) : null;
    rows.push({
      ingredientId,
      name: ingredient.name,
      unit: ingredient.unit,
      needQty,
      unitCostMinorUnits: unitCost,
      costMinorUnits,
      stockQty,
      shortage: tracked && needQty > (stocks[ingredientId] ?? 0),
    });
  }

  rows.sort((a, b) => a.name.localeCompare(b.name));
  return { rows, totalCostMinorUnits: total };
}
