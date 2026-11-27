import {
  cookingRecipes,
  ingredients,
  products,
} from "@sync-contract/generated/2026-11-27/api-synced-schema";
import { and, eq, inArray, isNull, like, sql } from "drizzle-orm";
import type { AiDb, ToolContext } from "./context";
import type { FtsMode } from "./fts-schema";

/**
 * recipes tool — saved cooking batch plans (batch calculator data that
 * synced to the server). Read-only over `cooking_recipes` + joins that
 * resolve ids to names, because GLM can only answer with names, never ids.
 *
 * Filter semantics: token-AND LIKE over the recipe name (each whitespace
 * token must appear, order-free) — "ayam goreng" matches "Ayam Bawang
 * Putih Goreng". Zero hits fall back to ALL recipes: the failure path
 * always degrades to MORE data, never none. Like is core SQLite — it
 * runs identically on local sqld (FTS5) and Turso cloud (Tantivy), the
 * two engines disagree on everything FTS.
 */

export interface RecipeBahanRow {
  nama: string;
  qty: number;
  satuan: string;
}

export interface RecipeProdukRow {
  nama: string;
  porsi: number;
}

export interface RecipeRow {
  name: string;
  bahan: RecipeBahanRow[];
  produk: RecipeProdukRow[];
}

interface RecipePayload {
  products?: Array<{ productId?: unknown; portions?: unknown }>;
  extraIngredients?: Array<{
    ingredientId?: unknown;
    qty?: unknown;
    displayUnit?: unknown;
  }>;
}

/**
 * Split a filter into lowercase LIKE-token conditions (one per word).
 * Non-alphanumeric characters are stripped; empty filter → [] (no filter).
 */
export function tokenizeFilter(filter: string): string[] {
  return filter
    .toLowerCase()
    .split(/\s+/)
    .map((token) => token.replace(/[^a-z0-9]/g, ""))
    .filter((token) => token.length > 0);
}

/**
 * Conversion factors mirrored from apps/pos-app/src/lib/units.ts
 * (base units: mass -> g, volume -> ml, count -> pcs). Keep in sync.
 */
const TO_BASE_FACTOR: Readonly<Record<string, number>> = {
  g: 1,
  kg: 1000,
  l: 1000,
  ml: 1,
  pcs: 1,
  sdm: 15,
  sdt: 5,
};

/**
 * Base quantity (g/ml/pcs) -> display quantity in `unit`. Unknown or
 * legacy free-text units pass through verbatim (never converted, never
 * break) — same contract as pos-app's units.ts.
 */
export function displayQty(
  baseQty: number,
  unit: string
): { qty: number; satuan: string } {
  const factor = TO_BASE_FACTOR[unit];
  if (factor === undefined || factor === 0) {
    return { qty: baseQty, satuan: unit };
  }
  return { qty: baseQty / factor, satuan: unit };
}

function parsePayload(raw: string): RecipePayload {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === "object" && parsed !== null) {
      return parsed as RecipePayload;
    }
  } catch {
    // Unparseable payload — degraded rows below, never a throw.
  }
  return {};
}

export async function recipes(
  db: AiDb,
  ctx: ToolContext,
  filter?: string
): Promise<RecipeRow[]> {
  const merchantId = ctx.merchantId;

  const fetchRows = async (
    nameLike?: string[],
    ids?: string[]
  ): Promise<RecipeRow[]> => {
    const conditions = [
      eq(cookingRecipes.merchantId, merchantId),
      isNull(cookingRecipes.deletedAt),
    ];
    if (nameLike?.length) {
      for (const token of nameLike) {
        conditions.push(like(cookingRecipes.name, `%${token}%`));
      }
    }
    if (ids?.length) {
      conditions.push(inArray(cookingRecipes.id, ids));
    }
    const recipeRows = await db
      .select({ id: cookingRecipes.id, name: cookingRecipes.name, payload: cookingRecipes.payload })
      .from(cookingRecipes)
      .where(and(...conditions));

    // Resolve ids → names in two batched lookups (ingredients, products).
    const ingredientIds = new Set(
      recipeRows.flatMap((r) => parsePayload(r.payload).extraIngredients ?? [])
        .map((b) => (typeof b.ingredientId === "string" ? b.ingredientId : ""))
        .filter((id) => id.length > 0)
    );
    const productIds = new Set(
      recipeRows.flatMap((r) => parsePayload(r.payload).products ?? [])
        .map((p) => (typeof p.productId === "string" ? p.productId : ""))
        .filter((id) => id.length > 0)
    );

    const ingredientNames = new Map<string, { nama: string; satuan: string }>();
    if (ingredientIds.size > 0) {
      const rows = await db
        .select({ id: ingredients.id, name: ingredients.name, unit: ingredients.unit })
        .from(ingredients)
        .where(eq(ingredients.merchantId, merchantId));
      for (const row of rows) {
        ingredientNames.set(row.id, { nama: row.name, satuan: row.unit });
      }
    }

    const productNames = new Map<string, string>();
    if (productIds.size > 0) {
      const rows = await db
        .select({ id: products.id, name: products.name })
        .from(products)
        .where(eq(products.merchantId, merchantId));
      for (const row of rows) {
        productNames.set(row.id, row.name);
      }
    }

    return recipeRows.map((row) => {
      const payload = parsePayload(row.payload);
      return {
        name: row.name,
        bahan: (payload.extraIngredients ?? [])
          .filter(
            (b) =>
              typeof b.ingredientId === "string" && typeof b.qty === "number"
          )
          .map((b) => {
            const meta = ingredientNames.get(b.ingredientId as string);
            const baseQty = b.qty as number;
            // Display unit priority: what the USER typed (payload
            // displayUnit) beats the ingredient's registered unit. The
            // qty travels in BASE units (g/ml/pcs) and is converted back
            // to the display unit — "1000 l" for a 1-liter brine was the
            // original sin here.
            const displayUnit =
              typeof b.displayUnit === "string" && b.displayUnit.length > 0
                ? b.displayUnit
                : meta?.satuan ?? "";
            const { qty, satuan } = displayQty(baseQty, displayUnit);
            return {
              nama: meta?.nama ?? String(b.ingredientId),
              qty,
              satuan,
            };
          }),
        produk: (payload.products ?? [])
          .filter((p) => typeof p.productId === "string" && typeof p.portions === "number")
          .map((p) => ({
            nama: productNames.get(p.productId as string) ?? String(p.productId),
            porsi: p.portions as number,
          })),
      };
    });
  };

  const tokens = filter ? tokenizeFilter(filter) : [];
  if (tokens.length > 0) {
    // Tier 1: FTS match (engine chosen by ctx.ftsMode). The match query
    // joins back to cooking_recipes with merchant + soft-delete filters —
    // the index holds EVERY merchant's rows and keeps soft-deleted names.
    const mode: FtsMode = ctx.ftsMode ?? "fts5";
    try {
      const query = tokens.map((t) => `${t}*`).join(" ");
      const idRows =
        mode === "turso"
          ? await db.all<{ id: string }>(
              sql`SELECT id FROM cooking_recipes WHERE fts_match(name, ${query})
                  AND merchant_id = ${merchantId} AND deleted_at IS NULL`
            )
          : await db.all<{ id: string }>(
              sql`SELECT cr.id as id FROM recipes_fts f
                  JOIN cooking_recipes cr ON cr.rowid = f.rowid
                  WHERE recipes_fts MATCH ${query}
                    AND cr.merchant_id = ${merchantId} AND cr.deleted_at IS NULL`
            );
      if (idRows.length > 0) {
        return fetchRows(undefined, idRows.map((r) => r.id));
      }
    } catch {
      // FTS unavailable for this engine/mode (e.g. USING fts on sqld) —
      // fall through to LIKE; degraded matching is the contract.
    }

    // Tier 2: LIKE token-AND (catches FTS-tokenizer edge cases).
    const liked = await fetchRows(tokens);
    if (liked.length > 0) {
      return liked;
    }
    // Tier 3: zero hits everywhere — loose phrasing or the recipe no
    // longer exists. Return ALL live recipes so GLM answers honestly
    // ("tidak ketemu, yang tersedia: ...") instead of inventing emptiness.
  }
  return fetchRows();
}
