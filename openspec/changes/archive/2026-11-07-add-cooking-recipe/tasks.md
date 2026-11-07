# Tasks

## 1. Sync contract — `cooking_recipes` table + `dimasak` reason

- [x] 1.1 Add `cooking_recipes` to `packages/sync-contract/src/local-synced-schema.ts` (id, merchantId, outletId, name, payload JSON text, `...localSyncColumns()`, sync indexes) mirroring sibling table style
- [x] 1.2 Add matching `cooking_recipes` to `packages/sync-contract/src/api-synced-schema.ts`
- [x] 1.3 Add `"dimasak"` to the `stockAdjustments.reason` enum in both schemas
- [x] 1.4 Register `cooking_recipes` row validator + pull projection in `apps/api/src/sync/service.ts` (follow the `product_ingredients` block: required fields, merchant scope, select); accept `dimasak` in the stock-adjustments validator
- [x] 1.5 API sync tests: pull/push round-trip for a `cooking_recipes` row; validator rejects bad payloads (missing name, non-JSON payload); `dimasak` accepted, unknown reasons rejected
- [x] 1.6 Verify `bun run test` (API) green and API dev boots with pushed schema (no drizzle-kit generate on the API)

## 2. Aggregation + scaling lib (TDD)

- [x] 2.1 Write failing unit tests for `computeBatchNeeds` (BOM scaling per portions, ad-hoc merge across products, same-ingredient summing, cost from latest purchase price, "—" when unpriced, shortage detection, total cost) in `apps/pos-app/src/lib/cooking/__test__/`
- [x] 2.2 Implement `apps/pos-app/src/lib/cooking/compute-batch.ts` until green (pure functions, JS re-guards on deletedAt/status at the query boundary)
- [x] 2.3 Write failing tests + implement `invertAnchor` (floor portions, remainder, scales other ingredients)
- [x] 2.4 Query layer: load recipes/ingredients/prices/stock for a batch (drizzle, outlet-scoped), test with mock-table pattern

## 3. "Sudah Dimasak" deduction (TDD)

- [x] 3.1 Failing integration-style tests: confirm dialog data lists ad-hoc ingredients only; deduction writes one `stock_adjustments` row per ingredient with reason `dimasak`, note carries recipe name; BOM ingredients untouched; negative stock allowed
- [x] 3.2 Implement the deduction write path (enqueue through the offline-first outbox, isSynced pattern) until green

## 4. Calculator page `/cooking-recipe` (TDD)

- [x] 4.1 Route + shell: add `/^\/cooking-recipe$/` to `FLOW_ROUTES` in `shell-config.ts` (+ test `getZone === "flow"`), Home menu entry in `home/lib/data.ts`, route registration in `routes.tsx`
- [x] 4.2 Failing render tests: product rows with portion steppers, recipe ✓ / "tanpa resep" badges, needs panel (qty/unit/cost/stock/KURANG text), footer totals
- [x] 4.3 Implement `pages/cooking-recipe/index.tsx` + components: product picker with steppers, ad-hoc line rows (edit qty inline, delete)
- [x] 4.4 Add-ingredient sheet: search over ingredients (name/unit/stock, habis marker), qty step in the ingredient's unit; failing tests then implementation
- [x] 4.5 Quick-create mini-form: name + unit + optional price → creates real ingredient (zero stock) via the inventory write path, attaches as ad-hoc line; failing tests then implementation
- [x] 4.6 Anchor sheet ("hitung dari bahan"): pick anchor ingredient, qty input, live preview (portions + remainder + scaled others), "Pakai ini" applies; failing tests then implementation
- [x] 4.7 Saved recipes: Simpan flow (name prompt → payload write), chips list, load-back (restores portions/ad-hoc/anchor), delete with sync; failing tests then implementation
- [x] 4.8 "Sudah Dimasak" confirmation dialog wired to the deduction path with reset-after-success; failing tests then implementation

## 5. Verification & docs

- [x] 5.1 Full `bun run test` in pos-app green; `tsc` clean; `bun run build` green; `ultracite fix` on touched paths
- [x] 5.2 Update `openspec/DOCUMENTED-LOG-PREFIX.md` + `logs/capture-adb-logcat.sh` LOG_FILTER if new `[COOKING:…]` log prefixes are added (per AGENTS.md this is mandatory when new prefixes ship)
- [x] 5.3 On-device smoke: build APK, run one real batch (recipe product + ad-hoc product + quick-created ingredient), verify needs panel, deduction in stock history with "Dimasak", save/reload/delete recipe, airplane-mode round trip
