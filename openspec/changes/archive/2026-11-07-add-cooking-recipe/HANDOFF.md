# HANDOFF — add-cooking-recipe

Updated: 2026-11-02 (implementation session). All work UNCOMMITTED — commit only on the user's explicit go.

## FINAL DESIGN: standalone recipe (user redesign #4, 2026-11-02)

- A recipe is STANDALONE: name + bahan list (batch totals for 1x masak) + optional yield estimation + optional product TAGS. The Porsi/Bahan mode, per-product steppers, and BOM aggregation in this calculator are RETIRED ("frankenstein BOM" per the user). Catalog BOM (`product_ingredients`) keeps its separate sale-time deduction — two paths never double-count.
- Payload (new shape): `{ extraIngredients: AdhocLine[], estimation?: { anchorIngredientId, qtyPerUnit }, productIds?: string[] }`. `parseCookingPayload` migrates legacy shapes (per-product products/modes/anchors → tags + estimation) read-only — legacy JSON never rewritten on disk.
- Form: name, "Bahan (untuk 1x masak)" as a compact GRID row (`BahanRow`: name | anchor star icon button | inline editable qty | unit | ✕), "Estimasi hasil (opsional)" (hint until a star marks the patokan; then takaran input), "Produk terkait (opsional)" tag chips (+in-form tag picker). Input-only. The patokan is marked inline via the row's star (PickPatokanSheet deleted) — one anchor at a time; removing the anchor bahan clears the estimation. New asset: `src/assets/star.svg` → `StarIcon`.
- Usage: needs panel (bahan × stock × cost, KURANG/tidak dipantau), estimate line (batch anchor qty ÷ takaran, floor) when estimation exists, Sudah Dimasak → deducts tracked bahan (reason dimasak) + per-tag "update stok produk" (+N pcs). Untracked tagged product → warning "belum dipantau — akan diaktifkan" in the dialog; confirming enables tracking (`ensureTracked`) then bumps (`applyStockDelta`) — `bumpProductStock()` in batch-store.
- LoadContext: `bom` always empty (retired, kept for legacy callers), gained `productStocks`.
- Tests: 316/316 pos-app, tsc 0, build ✓, ultracite clean. Spec delta rewritten for the standalone model.

## Preset units (2026-11-02, DB values normalized)

- `src/lib/units.ts` = single source of truth: DB codes `g|kg|ml|l|pcs` (BASE = g/ml/pcs), UI labels `gr|Kg|Liter|ml|Pcs`, `toBase/fromBase`, `normalizeUnit` (synonyms → code, unknown → null = pass-through), `formatBaseQty(base, kind)` auto-scale (g→kg, ml→l at 1000+).
- Migration `0008_normalize_units.sql` (+ journal entry + snapshot copy of 0007 — data migration, NOT drizzle-kit generated): `UPDATE ingredients SET unit = <code>` for known synonyms; unknown strings untouched. Read-path also tolerates legacy strings (`normalizeUnit` null → verbatim display, no conversion).
- **CRASH FIX (2026-11-03):** baresync's migration runner splits SQL on the SINGULAR `--> statement-breakpoint` token (db_worker.rs:464) while drizzle writes PLURAL `breakpoints` — every statement after the first got an "s" prefix → `near "s": syntax error` → plugin init panic → native abort at startup (app.log). Fix: 0008 carries NO breakpoint markers (runs via execute_batch, verified against sqlite with legacy values). **Requires APK rebuild.** Any future hand-written migration must use SINGULAR markers or none.
- Wired: ingredient-form chips (codes + labels, legacy normalized on load), cooking AddIngredientSheet (unit chips replace free text), cooking BahanRow (per-row unit DROPDOWN — view in g or kg, stored to base; `viewUnits` is PARENT-owned because `For` re-creates rows and resets child signals).
- Rollout DONE (2026-11-02): goods-receipt per-line unit dropdown (`toBaseReceiptLine` in receipts.ts — qty scales up, per-unit cost scales down to base, minor units recomputed), stocktake table/list labels, needs-panel + cook-dialog labels. sdt/sdm (5/15 ml) added as RECIPE-ONLY volume units — in BahanRow dropdowns, never offered as a stock/ingredient unit; stocktake auto-scale display still open (cosmetic). EstimationEditor takaran input stays in the ingredient's base unit (no dropdown) — acceptable, note if user asks.

## Mode + displayUnit return (user redesign #5, 2026-11-03)

- The screenshot proved it: brine 1 L got "≈ 1000 porsi (Air 1.000 ÷ 1)" — patokan-only is nonsense for non-porsi recipes. Mode RETURNS to the form as PENAKARAN: Porsi (resep untuk N porsi → payload `portions`) / Patokan (★ + takaran → payload `estimation`). Usage page gets the matching COOK-TIME control: porsi → "Masak N porsi" stepper (default base); patokan → "Masak pakai X [unit▾]" → yield + scaling. Both reduce to a scale FACTOR: needs, batch cost, and Sudah Dimasak deduction all scale by it (porsi: N/base; patokan: punyaQty ÷ batch-anchor-qty).
- displayUnit: AdhocLine gained `displayUnit?` — the row's unit dropdown choice persists into the payload; NeedsPanel + cook dialog render via it, falling back to formatBaseQty auto-scale by the registered unit's kind (2.000 g registered-kg → "2 Kg"). Root cause of "30 Kg bawang": usage showed base number with the registered-unit label, dropping the form's display preference.
- parse: mode default = "patokan" when estimation exists else "porsi"; portions passthrough; displayUnit passthrough. Legacy payloads: mode porsi + portions 1 = factor 1 (unchanged behavior).
- Tests 343/343, tsc 0, build ✓. Spec delta needs re-sync at archive time (still describes mode-less standalone).

## Takaran REMOVED (user, 2026-11-03)

- Patokan mode no longer has "takaran per porsi" (brine proved it meaningless — "≈ 1000 porsi"). Payload: `patokanId` replaces `estimation` (legacy estimation.anchorIngredientId → patokanId on parse; takaran ratio dropped). Form patokan branch = info line only ("Patokan: air — resep pakai X per batch"); star sets patokanId + flips mode. Usage patokan = "Masak pakai X [unit▾]" → "≈ N× resep" (factor = X ÷ batch patokan qty) — needs + Sudah Dimasak scale by it. All 345 tests/tsc/build/ultracite green. Spec delta still needs re-sync at archive.

## Update-form hang FIXED (2026-11-03, caught in Tauri Console logcat)

- Symptom: after confirming save in update form, app UI died (back/taps dead, native select/input still alive) — NOT a native crash; raw `adb logcat` showed `E/Tauri/Console ... usage.tsx - Uncaught (in promise) ReferenceError: Cannot access 'batchAnchorQty' before initialization`.
- Cause: `factor` createMemo evaluated EAGERLY at mount and referenced `batchAnchorQty` declared later — TDZ. Only triggers when recipe data is already cached at mount (right after save → navigate back). Fix: declare `batchAnchorQty` before `factor`.
- Lesson: unfiltered `adb logcat -d | grep -i "Tauri/Console"` catches JS errors the filtered capture script DROPS (normal-mode filter only keeps [JS] [DOMAIN:] logger lines). Check that FIRST when "stuck" symptoms appear.

## LEGACY CUT (user-ordered "JANGAN PERNAH KEEP LEGACY CODE", 2026-11-03)

- `parseCookingPayload` rewritten: ONLY the final shape (mode/portions/patokanId/extraIngredients+displayUnit/productIds). All legacy branches deleted (estimation, per-product products, anchorIngredientId/anchorQtyPerUnit, takaran). `CookingEstimation` type removed; payload `mode`/`portions` now REQUIRED.
- `computeBatchNeeds` slimmed: `products`/`bom`/`BomLine` params removed (recipes are standalone — adhocLines only). BatchContext.bom removed.
- Wipe plan (user consented): `adb shell pm clear com.sakti_dev.umkmsmart` (device was disconnected at run time — user runs it) + server-side junk resep/bahan tables cleaned via API. Migration 0008 kept in chain (harmless, normalizes any rows); no new legacy branches added anywhere.
- Remaining follow-up: usage-page "Masak pakai" unit dropdown default fix regression test (2 Liter case) is in usage.test.

## State

- **Tests:** pos-app 316/316, tsc 0, build ✓, ultracite check clean on `src/pages/cooking-recipe` + `src/lib/cooking`. API 134/134 (includes 7 new `cooking-recipes` sync tests in `apps/api/src/sync/__test__/cooking-recipes.test.ts`).
- **Contract:** `cookingRecipes` table added to `packages/sync-contract/src/{local,api}-synced-schema.ts` + `sync.config.ts` (scopeColumn merchantId, BEFORE productIngredients in table order — registry test asserts contract order). Generated snapshot: `generated/2026-11-01/` — **API code (`sync/service.ts`, `startup/routes.ts`, `sync/__test__/registry.test.ts`) imports this dated path**; a future regeneration must bump those imports to the new date.
- **`stockAdjustments.reason` gained `"dimasak"`** in both schemas + runtime whitelist (`requiredAdjustmentReason` in service.ts). **Deploy the API before shipping the APK** (old API rejects `dimasak` adjustments).
- **Local migration:** `apps/pos-app/src-tauri/migrations/0007_cooking_recipes.sql` (drizzle-kit generate — local side only; NEVER generate on the API DB, it is push-based).
- **API DB:** schema pushed (`bun run db:push` in apps/api) — cooking_recipes exists locally.

## Architecture

- `src/lib/cooking/compute-batch.ts` — pure math: `computeBatchNeeds` (BOM×portions + ad-hoc merge + latest-price cost + shortage) and `invertAnchor` (floor portions + remainder). No DB.
- `src/lib/cooking/batch-store.ts` — queries + writes: `loadBatchContext` (BOM/ingredients/latestCosts/stocks), `listCookingRecipes`/`getCookingRecipe` (payload JSON parse + soft-delete re-guard), `saveCookingRecipe`/`deleteCookingRecipe` (enqueueChange; delete pushes as **`"update"`** — LocalChangeOperation is only `insert|update`), `recordBatchCooked` (one `createStockAdjustment` per ad-hoc line, reason `dimasak`, negative qty). Logs under `[COOKING:*]` (documented in `openspec/DOCUMENTED-LOG-PREFIX.md`; LOG_FILTER updated in `logs/capture-adb-logcat.sh`).
- `src/pages/cooking-recipe/` — page on SubPageShell (`/cooking-recipe`, FLOW_ROUTES entry + test, Home menu entry "Kalkulator Resep" in `home/lib/data.ts`). index.tsx = state; sections.tsx = ProductRow/NeedsPanel/SavedRecipeChips/ProductPickerSheet/AddIngredientSheet/AnchorSheet. Sheet renders inside page tests via Dialog portals; tests mock `~/lib/cooking/batch-store` + `~/db/catalog` + `~/db/ingredients` but run compute-batch REAL.
- Quick-created ingredients (name+unit only — `ingredients` has NO cost column, price comes from goods receipts) are held in a `createdIngredients` overlay signal so the picker/needs see them before refetch lands.

## Gotchas learned this change (also in the skill)

- `bun x ultracite fix` CORRUPTS nested `<Show fallback={<Show …>}>` JSX (duplicates the fallback prop, drops `when`). Restore and hand-apply the class/attribute sorts instead.
- vi.mock factory cannot see module-scope consts (TABLE map) — build lookup tables inside the factory from the schema import.
- `Object.assign(asyncFn, {where, orderBy})` is NOT thenable — await returns the function. Use `Object.assign(realPromise, {...})`.

## Untracked ingredients (added post-review 2026-11-02)

Brining case: air/es have no stock row. `"ingredientId in ctx.stocks"` = tracked registry — untracked lines read "tidak dipantau", never KURANG, and are EXCLUDED from "Sudah Dimasak" (`deductibleLines()`). Quick-create passes `trackStock: false` to `createIngredient` (new optional field, default true — inventory flows unchanged). BatchNeedRow.stockQty is now `number | null`.

## Recipe-level ad-hoc (user redesign #3, 2026-11-02)

- The query name is ONLY the recipe name — experiments add NO dish row (`products: []` in payload). Ad-hoc ingredients are recipe-level (single `adhocLines` signal, "Bahan tambahan" section under the name field, no per-product attribution). ProductRow lost its adhoc UI. `adhocCount`/`deductibleLines` read the flat list; save dialog has no name input.

## Name-from-picker flow (user redesign #2, 2026-11-02)

- "+ Buat resep baru" on the list opens ProductPickerSheet; picking/creating navigates to `/cooking-recipe/new?name=<dish>&productId=<id|absent>`. Calculator parses the query once (queryApplied guard + waits for catalog): sets the "Nama resep" TextField and pre-adds the product row (experiment when no productId). No "+ Tambah produk" button; no name input in the save dialog (name field lives in the form).

## List-first + experiments (added post-review 2026-11-02)

- `/cooking-recipe` = LIST (saved recipes, create CTA, delete lives here); calculator at `/cooking-recipe/new` + `/cooking-recipe/:id` (routes.tsx: `/new` registered before `/:id`). FLOW_ROUTES widened to the whole subtree. Save navigates back to the list.
- Experiment dishes (PickerField create-from-search pattern, user-requested): type in the product search → "Buat masakan eksperimen \"X\"" button creates instantly from the typed text (visible only when no exact name match). Free-form name, ad-hoc lines only; payload products entry `{productId: null, name, portions}`; internal synthetic id `exp-<n>`. `CookingRecipePayload.products[].productId` is now `string | null`.
- Tests: `__test__/list.test.tsx` (list) + `__test__/calculator.test.tsx` (moved from index.test.tsx; renders via `MemoryRouter` + `createMemoryHistory().set(...)` — testing-library's `location` option is broken under bun (dynamic .jsx import). Route defs must use `/:id` not `/*` so `params.id` fills).

## Decimal quantities (added post-review 2026-11-02)

`NumberFieldInput` gained `decimal?: boolean` (default false = integer/rupiah, untouched): decimal mode accepts `.`/`,`, keeps only the first separator, `inputMode="decimal"`, value props render id-ID fractional ("1,5"). Used by the tambah-bahan qty in the cooking calculator; money fields elsewhere stay integer.

## Three-page restructure (user design #4, 2026-11-02)

- Routes: `/cooking-recipe` (list) · `/cooking-recipe/form?mode=create|update&id=…` (input-only form: nama resep, menu rows with per-product mode toggle Porsi/Bahan, bahan tambahan, Simpan) · `/cooking-recipe/:id` (USAGE: read-only + portions by stored mode + NeedsPanel + Estimasi biaya + Sudah Dimasak + Update button). No output tables in the form; cooking lives on usage.
- Per-product `mode: "porsi"|"anchor"` added to payload products (parse passthrough). Usage anchor control: `AnchorQtyControl` propagates portions via `applyQty` (the propagation was the bug the usage tests caught). Form owns `anchorQty` per product in a PARENT signal — row-local state dies on `For` re-render when portions change.
- Tests: `__test__/form.test.tsx` + `__test__/usage.test.tsx` (MemoryRouter + createMemoryHistory().set initial path; `/new` route replaced by `/form`).

## Design (final): mode is RECIPE-level (user, 2026-11-02)

- The Porsi/Bahan toggle sits directly under Nama resep in the form and is ALWAYS visible (it used to be buried in product rows — invisible for experiments with zero rows).
- Payload: `mode`, `anchorIngredientId`, `anchorQtyPerUnit`, `portions` (base servings) at RECIPE level; per-product mode/anchor fields are deprecated legacy (migrated to recipe level by the form's loadRecipe; legacy BOM ratio read via direct loadBatchContext if ctx query hasn't landed).
- Porsi mode: menu section with in-form product picker (add-product button) + per-product steppers. Bahan mode: patokan editor (PickPatokanSheet + takaran per porsi, decimal) + base-portion input; products saved as [].
- Usage: porsi → steppers; anchor → AnchorPanel ("punya X" → floor portions, "= N porsi · sisa" preview); kebutuhan appends patokan line (portions × takaran) as adhoc UNLESS the BOM already covers that ingredient (avoids double count). Sudah Dimasak unchanged (tracked adhoc only — the patokan line is display-only and NOT deducted).
- ProductPickerSheet keeps optional `onCreateExperiment` (list page free-form naming); the form's in-form picker passes only onPick.

## Pending

- 5.3 on-device smoke (APK rebuild): one real batch with recipe product + no-recipe product + quick-created ingredient; verify needs panel, KURANG marker, "Sudah Dimasak" → stock history shows "dimasak", save/reload/delete recipe, airplane-mode round trip.
- Commit (user's explicit go; `--no-verify` for the apps/ai suite needs sqld).
