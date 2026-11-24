import dayjs from "dayjs";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db, TABLE } from "~/db";
import {
  applyStockDelta,
  createStockAdjustment,
  ensureTracked,
} from "~/db/inventory";
import { getSyncClient } from "~/lib/api/sync";
import { currentMerchantId } from "~/lib/auth/session";
import { normalizeUnit } from "~/lib/units";
import { createLogger } from "~/lib/utils";
import type { AdhocLine, IngredientRef } from "./compute-batch";

const cookingLogger = createLogger({
  domain: "COOKING",
  module: "batch-store",
});

/**
 * A cooking recipe is STANDALONE: a bahan list for one cooking session,
 * an optional yield estimation and optionally linked product tags.
 * (Products are NOT a portioned menu — BOM-driven cooking was retired.)
 */
export interface CookingRecipePayload {
  /** Batch bahan list — total qty for one cooking session. */
  readonly extraIngredients: readonly AdhocLine[];
  /**
   * How the usage page scales the batch: "porsi" (masak N porsi, bahan
   * scales by N ÷ portions) or "patokan" (punya X patokan → derived).
   */
  readonly mode: "porsi" | "patokan";
  /** Free-form cooking tutorial / steps (markdown), rendered on the usage page. */
  readonly note?: string;
  /** The starred bahan (patokan) — batch qty of it is the scale base. */
  readonly patokanId?: string;
  /** Base servings of the stored bahan list (mode "porsi"). */
  readonly portions: number;
  /** Linked catalog products (tags; optional). */
  readonly productIds?: readonly string[];
}

export interface CookingRecipeSummary {
  readonly id: string;
  readonly name: string;
  readonly updatedAt: string;
}

export interface CookingRecipeFull extends CookingRecipeSummary {
  readonly payload: CookingRecipePayload;
}

export interface BatchContext {
  /** Kept for legacy callers; always empty — BOM cooking was retired. */
  readonly bom: readonly never[];
  readonly ingredients: readonly IngredientRef[];
  /** ingredientId → latest receipt unit cost (minor units); null = unpriced. */
  readonly latestCosts: Readonly<Record<string, number | null>>;
  /** productId → on-hand qty (missing = untracked product). */
  readonly productStocks: Readonly<Record<string, number>>;
  /** ingredientId → on-hand qty at the current outlet (missing = untracked). */
  readonly stocks: Readonly<Record<string, number>>;
}

function requireMerchantId(): string {
  const merchantId = currentMerchantId();
  if (!merchantId) {
    throw new Error("cooking: no active merchant");
  }
  return merchantId;
}

export function parseCookingPayload(raw: string): CookingRecipePayload {
  const parsed: unknown = JSON.parse(raw);
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    !Array.isArray((parsed as { extraIngredients?: unknown }).extraIngredients)
  ) {
    throw new Error("cooking: payload is not a batch plan");
  }
  const plan = parsed as CookingRecipePayload;
  return {
    mode: plan.mode === "patokan" ? "patokan" : "porsi",
    portions: plan.portions ?? 1,
    patokanId: plan.patokanId,
    extraIngredients: plan.extraIngredients,
    productIds: plan.productIds ?? [],
    note: plan.note,
  };
}

export async function loadBatchContext(
  productIds: readonly string[]
): Promise<BatchContext> {
  requireMerchantId();

  const [ingredientRows, costLines, stockRows, productStockRows] =
    await Promise.all([
      db
        .select({
          id: TABLE.ingredients.id,
          name: TABLE.ingredients.name,
          unit: TABLE.ingredients.unit,
        })
        .from(TABLE.ingredients)
        .where(and(isNull(TABLE.ingredients.deletedAt))),
      db
        .select({
          targetId: TABLE.goodsReceiptLines.targetId,
          unitCostMinorUnits: TABLE.goodsReceiptLines.unitCostMinorUnits,
          createdAt: TABLE.goodsReceiptLines.createdAt,
        })
        .from(TABLE.goodsReceiptLines)
        .where(and(isNull(TABLE.goodsReceiptLines.deletedAt))),
      db
        .select({
          targetId: TABLE.inventoryStocks.targetId,
          onHandQty: TABLE.inventoryStocks.onHandQty,
        })
        .from(TABLE.inventoryStocks)
        .where(
          and(
            eq(TABLE.inventoryStocks.targetType, "ingredient"),
            isNull(TABLE.inventoryStocks.deletedAt)
          )
        ),
      db
        .select({
          targetId: TABLE.inventoryStocks.targetId,
          onHandQty: TABLE.inventoryStocks.onHandQty,
        })
        .from(TABLE.inventoryStocks)
        .where(
          and(
            eq(TABLE.inventoryStocks.targetType, "product"),
            isNull(TABLE.inventoryStocks.deletedAt)
          )
        ),
    ]);

  const wanted = new Set(productIds);
  const productStocks: Record<string, number> = {};
  for (const row of productStockRows) {
    if (wanted.has(row.targetId)) {
      productStocks[row.targetId] = row.onHandQty;
    }
  }

  // Latest non-null purchase price per ingredient (laporan's proven
  // pattern), then NORMALIZED to base units: receipts record the price
  // per the ingredient's registered unit (per Kg, per L), while recipe
  // quantities are in base units (g/ml). Without this, a 30 g recipe
  // line would cost 30 × the per-Kg price.
  const latestCosts: Record<string, number | null> = {};
  const latestAt = new Map<string, string>();
  for (const line of costLines) {
    if (line.unitCostMinorUnits == null) {
      latestCosts[line.targetId] ??= null;
      continue;
    }
    const prevAt = latestAt.get(line.targetId);
    if (prevAt === undefined || line.createdAt > prevAt) {
      latestCosts[line.targetId] = line.unitCostMinorUnits;
      latestAt.set(line.targetId, line.createdAt);
    }
  }

  const unitByIngredient = new Map(
    ingredientRows.map((row) => [row.id, row.unit])
  );
  for (const [targetId, cost] of Object.entries(latestCosts)) {
    if (cost == null) {
      continue;
    }
    const code = normalizeUnit(unitByIngredient.get(targetId) ?? "");
    // kg→g and l→ml divide by 1000; g/ml/pcs are already base.
    const divisor = code === "kg" || code === "l" ? 1000 : 1;
    latestCosts[targetId] = Math.round(cost / divisor);
  }

  const stocks: Record<string, number> = {};
  for (const row of stockRows) {
    stocks[row.targetId] = row.onHandQty;
  }

  return {
    bom: [],
    ingredients: ingredientRows.map((i) => ({
      id: i.id,
      name: i.name,
      unit: i.unit,
    })),
    latestCosts,
    stocks,
    productStocks,
  };
}

/* ── Saved cooking recipes ─────────────────────────────────────── */

export async function listCookingRecipes(): Promise<CookingRecipeSummary[]> {
  requireMerchantId();
  const rows = await db
    .select({
      id: TABLE.cookingRecipes.id,
      name: TABLE.cookingRecipes.name,
      updatedAt: TABLE.cookingRecipes.updatedAt,
      deletedAt: TABLE.cookingRecipes.deletedAt,
    })
    .from(TABLE.cookingRecipes)
    .orderBy(desc(TABLE.cookingRecipes.updatedAt));

  // JS re-guard: sync upserts could resurrect soft-deleted rows.
  return rows
    .filter((r) => r.deletedAt == null)
    .map(({ id, name, updatedAt }) => ({ id, name, updatedAt }));
}

export async function getCookingRecipe(
  id: string
): Promise<CookingRecipeFull | null> {
  requireMerchantId();
  const rows = await db
    .select({
      id: TABLE.cookingRecipes.id,
      name: TABLE.cookingRecipes.name,
      payload: TABLE.cookingRecipes.payload,
      updatedAt: TABLE.cookingRecipes.updatedAt,
      deletedAt: TABLE.cookingRecipes.deletedAt,
    })
    .from(TABLE.cookingRecipes);

  const row = rows.find((r) => r.id === id);
  if (!row || row.deletedAt != null) {
    return null;
  }
  return {
    id: row.id,
    name: row.name,
    updatedAt: row.updatedAt,
    payload: parseCookingPayload(row.payload),
  };
}

export async function saveCookingRecipe({
  id,
  name,
  payload,
}: {
  readonly id?: string;
  readonly name: string;
  readonly payload: CookingRecipePayload;
}): Promise<string> {
  const merchantId = requireMerchantId();
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    throw new Error("cooking: recipe name is required");
  }
  const now = dayjs().toISOString();
  const payloadJson = JSON.stringify(payload);

  return await getSyncClient().writeTransaction(db, async (tx) => {
    let rowId: string;
    if (id) {
      await tx
        .update(TABLE.cookingRecipes)
        .set({
          name: trimmed,
          payload: payloadJson,
          updatedAt: now,
        })
        .where(eq(TABLE.cookingRecipes.id, id));
      rowId = id;
    } else {
      const [row] = await tx
        .insert(TABLE.cookingRecipes)
        .values({
          merchantId,
          name: trimmed,
          payload: payloadJson,
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: TABLE.cookingRecipes.id });
      rowId = row.id;
    }
    await getSyncClient().enqueueChange(tx, {
      operation: id ? "update" : "insert",
      rowId,
      table: TABLE.cookingRecipes,
    });
    cookingLogger.info("recipe_saved", { rowId, name: trimmed });
    return rowId;
  });
}

export async function deleteCookingRecipe(id: string): Promise<void> {
  requireMerchantId();
  const now = dayjs().toISOString();
  await getSyncClient().writeTransaction(db, async (tx) => {
    await tx
      .update(TABLE.cookingRecipes)
      .set({
        deletedAt: now,
        updatedAt: now,
      })
      .where(eq(TABLE.cookingRecipes.id, id));
    await getSyncClient().enqueueChange(tx, {
      operation: "update",
      rowId: id,
      table: TABLE.cookingRecipes,
    });
    cookingLogger.info("recipe_deleted", { rowId: id });
  });
}

export async function recordBatchCooked(
  lines: readonly AdhocLine[],
  note?: string
): Promise<number> {
  if (lines.length === 0) {
    return 0;
  }
  for (const line of lines) {
    await createStockAdjustment({
      targetType: "ingredient",
      targetId: line.ingredientId,
      qtyDelta: -line.qty,
      reason: "dimasak",
      note,
    });
  }
  cookingLogger.info("batch_cooked", { lines: lines.length });
  return lines.length;
}

/**
 * Add finished-output qty to a tagged product's stock ("jadi 18 pcs").
 * Untracked products start tracking here (the usage page warns first).
 */
export async function bumpProductStock(
  productId: string,
  delta: number
): Promise<void> {
  if (delta === 0) {
    return;
  }
  await getSyncClient().writeTransaction(db, async (tx) => {
    await ensureTracked(tx, "product", productId);
    await applyStockDelta(tx, "product", productId, delta);
  });
  cookingLogger.info("product_stock_bumped", { productId, delta });
}
