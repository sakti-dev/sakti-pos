# Design

## Context

Products already carry BOM recipes (`product_ingredients.qtyPerUnit`, fractional ok, per 1 product unit). Ingredients have units, stock (`inventory_stocks`), and purchase price history (`goods_receipt_lines.unitCostMinorUnits`). Stock changes flow through two paths: automatic deduction at sale time (recipe-backed) and manual `stock_adjustments` (enum reason: `rusak|hila|…|lainnya`). New synced tables need: local schema (`packages/sync-contract/src/local-synced-schema.ts`), API schema (`api-synced-schema.ts`), and a row validator + pull projection in `apps/api/src/sync/service.ts`; the API DB receives schema via push (drizzle-kit generate is forbidden there). Client writes to synced tables go through the existing isSynced/outbox pattern — no special transport work.

See proposal.md for motivation; see the cooking-recipe spec delta for behavior.

## Goals / Non-Goals

**Goals:**

- One `/cooking-recipe` page: calculator (products + portions + ad-hoc lines), aggregated needs panel, saved-recipe chips, sticky footer
- Two scaling directions: portions (default) and ingredient-quantity-driven with floor rounding + remainder
- "Sudah Dimasak" deducts only ad-hoc ingredients, visible in stock history
- Quick-create of missing ingredients as real inventory ingredients
- Everything offline-first; saved recipes sync across devices

**Non-Goals:**

- Unit-conversion engine (ad-hoc qty uses the ingredient's unit as-is)
- Per-portion inverse scaling for products without recipes
- Recipe editing from the calculator (product recipes are managed in inventory/menu, as today)
- Weekly menus, substitution, export/print

## Decisions

### 1. One synced table with a JSON payload, not three normalized tables

`cooking_recipes`: `id, merchantId, outletId, name, payload (text JSON), …localSyncColumns()`. Payload: `{ products: [{productId, portions, anchorIngredientId?}], extraIngredients: [{ingredientId, qty}] }`.

- Rationale: recipes are small, are always loaded whole into the calculator, and never queried relationally. One table keeps the sync contract and validator surface minimal (one validator, one projection).
- Alternative rejected: `cooking_recipes` + child lines tables — more contract/API work, zero query benefit.

### 2. Anchor scaling inverts the existing BOM ratio; anchor id lives in the payload

No new columns or conversion engine. `portions = floor(qtyOnHand / qtyPerUnit(anchor))`; remainder shown; other ingredients scale to `portions`. The anchor choice is per-product inside the payload (`anchorIngredientId`) so a reloaded recipe pre-selects it. No schema-level "primary ingredient" — the anchor is a calculator concern, and hard-coding it into `product_ingredients` would force a migration for marginal benefit.

### 3. "Dimasak" becomes a real stock-adjustment reason

Add `"dimasak"` to `stockAdjustments.reason` enum in both schemas + the API validator. Rationale: the spec requires deductions visible in stock history; a real reason keeps history filterable and honest. `note` carries the batch context (recipe name if saved). Alternative rejected: reusing `lainnya` + note — invisible in reason filters, ambiguous with hand-made adjustments.

### 4. Deduction scope is decided by data shape, not a flag

Ad-hoc lines are the only lines without a `productIngredients` backing, so "Sudah Dimasak" deducts exactly the calculator's ad-hoc set (one adjustment per ingredient, negative `qtyDelta`, `targetType: "ingredient"`). Recipe-backed needs are never deducted here — sale-time deduction already covers them; double deduction is the failure mode this decision exists to prevent.

Negative stock is allowed through this path (real kitchens cook before restocking); the confirmation dialog lists every deduction before writing, per spec. Untracked ingredients (no stock row — air, es) are excluded from the deduction set: the stocks map keys double as the tracked registry, so `"ingredientId in stocks"` decides deductibility, and their needs line reads "tidak dipantau" instead of a shortage. Quick-create therefore does NOT auto-track (`createIngredient` gained `trackStock?: boolean`, default true) — created bahan start untracked and can be tracked later via inventory's "Mulai Pantau Stok".

### 5. Quick-create uses the normal ingredient-creation flow, triggered inline

The picker's "Buat bahan baru" opens a mini-form (name, unit) that creates the ingredient through the same write path inventory uses (synced row, zero stock), then continues into the quantity step. No price field: `ingredients` has no cost column — purchase price is owned by goods receipts, so a new ingredient's cost shows "—" until its first receipt. No free-text memo ingredients.

### 6. Aggregation lib is pure and unit-tested

`computeBatchNeeds(products, portionsMap, adhocLines, prices, stock)` → per-ingredient `{needQty, unit, costMinorUnits|null, stockQty, shortage}` + total cost; plus `invertAnchor(anchorQty, qtyPerUnit)` → `{portions, remainder}`. Pure functions over passed-in data — same testability pattern as the laporan reports lib (mock drizzle at the boundary, JS re-guards on status/deletedAt).

### 7. Page placement: list-first, flow zone

`/cooking-recipe` is the LIST page (saved recipes + create CTA + delete); the calculator lives at `/cooking-recipe/new` and `/cooking-recipe/:id` (deep-link loads the recipe — the loader fetches the catalog itself, not the page-level query, to avoid the async race). Experiment dishes (user, post-review): free-form named dishes that are not sellable menu items — payload entries carry `productId: null` + `name`; the sync validator's payload check already accepts them. Both subtree routes are in `FLOW_ROUTES`.

`/^\/cooking-recipe$/` added to `FLOW_ROUTES` in `shell-config.ts` (like `/laporan`): sub-page header with back button, no dashboard chrome, `getNavKey` → home. Home menu entry in `home/lib/data.ts`.

## Risks / Trade-offs

- **JSON payload is opaque to SQL** — fine for load-whole-recipe access, but if future needs demand "find recipes using ingredient X", we add a projection or child table then (documented escape hatch).
- **Negative stock via dimasak** could mask shrinkage if used carelessly — mitigated by the explicit confirmation listing quantities and the visible "Dimasak" reason in history.
- **Enum addition touches contract + API validator + device schema in lockstep** — older app versions won't send `dimasak` (they don't have the feature), and the API must accept it before any device ships the feature; deploy order: API first.
- **Floor rounding** under-prepares by up to one portion (remainder shown explicitly) — chosen over fractional portions because kitchens cook whole batches.
