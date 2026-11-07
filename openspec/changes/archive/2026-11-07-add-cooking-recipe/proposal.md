# Proposal

## Why

The owner cooks menu in batches ("masak pagi") and currently has no tool to answer "kalau masak 20 porsi ayam goreng + 10 es teh, bahan apa saja dan berapa yang harus disiapkan?". Products may have saved BOM recipes (product_ingredients) but nothing aggregates them across products, scales them, or helps with products that have no recipe — and raw-material stock changes only at sale time, so prep-time planning is guesswork.

## What Changes

- New **Cooking Recipe calculator** page at `/cooking-recipe` (Home menu entry, flow zone):
  - Pick products + portion counts; products with saved recipes auto-aggregate their BOM; products without recipes accept ad-hoc ingredient lines (batch totals, per session, not saved to the product's recipe)
  - Bidirectional scaling: drive the math from **portions** (default) or from a **base ingredient quantity** ("punya 2 kg ayam") — the calculator inverts the BOM ratio to portions, rounds **down**, and shows the leftover; the chosen anchor ingredient is remembered in the saved recipe's payload
  - Aggregated ingredient panel: total need (qty + unit), estimated cost (latest purchase price × qty), current stock, and an explicit **KURANG** marker when need exceeds stock (never color-only)
  - Sticky footer: total estimated batch cost + **Simpan** (save as a named cooking recipe) + **Sudah Dimasak** (deduct)
  - **Sudah Dimasak** deducts stock **only for ad-hoc ingredients** (BOM ingredients deduct automatically at sale time — deducting here would double-count), recorded as a stock adjustment with reason "Dimasak" so it appears in stock history; stock may go negative (shown with warning) since real-world cooking can precede restocking
  - Ad-hoc lines may reference **new ingredients not yet in inventory**: a quick-create mini-form (name, unit, optional last purchase price) creates a real synced ingredient with zero stock, so it connects to future goods receipts instead of becoming dead memo text
  - **Saved cooking recipes** (named, e.g. "Ayam goreng pagi"): stored in a new synced `cooking_recipes` table (products + portions + ad-hoc lines + last anchor), listed as chips on the page, tap to load back into the calculator, deletable (soft delete)
- Ad-hoc quantities use the ingredient's unit as-is; **no automatic unit conversion** and **no per-portion inverse for ad-hoc-only products** (no baseline ratio exists)
- Explicitly out of scope: unit-conversion engine, nested/ingredient substitution, weekly menu planning, export/print

## Capabilities

### New Capabilities

- `cooking-recipe`: the batch cooking calculator — product selection with portion scaling (portion-driven and ingredient-quantity-driven), ad-hoc ingredient lines with quick-create of new ingredients, aggregated needs with cost/stock/shortage info, "Sudah Dimasak" stock deduction, and saved cooking recipes (synced `cooking_recipes`)

### Modified Capabilities

<!-- none: existing capabilities' requirements are unchanged. The calculator reuses
ingredients/inventory/menu data and existing stock-adjustment flows; quick-create
uses the same ingredient-creation behavior ingredients already define. -->

## Impact

- **Sync contract** (`packages/sync-contract`): new `cooking_recipes` table in `local-synced-schema.ts` + `api-synced-schema.ts`
- **API** (`apps/api/src/sync/service.ts`): row validator + pull projection for `cooking_recipes` (+ tests); schema reaches the API DB via push (never `drizzle-kit generate` there)
- **POS app** (`apps/pos-app`): new `pages/cooking-recipe/` (calculator, add-ingredient sheet, anchor sheet, saved-recipe chips), aggregation lib (BOM scaling + ad-hoc merge + cost + shortage + anchor inversion), stock-deduction write path, Home menu entry (`home/lib/data.ts`), `FLOW_ROUTES` entry in `shell-config.ts`, tests
- Reuses existing patterns: ingredients table + picker UI, stock adjustment recording, Kobalte components, drizzle queries with JS re-guards
