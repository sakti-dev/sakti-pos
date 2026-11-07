# Spec Delta — cooking-recipe

## Purpose

The cooking recipe calculator helps the owner prepare a cooking batch. A recipe is STANDALONE: a named bahan list for one cooking session (batch totals), optionally with a yield estimation (patokan ingredient ÷ takaran) and optionally tagged to catalog products. Products are NOT a portioned menu here — BOM-driven cooking is retired; the catalog product BOM keeps its separate sale-time deduction. Cooking a batch deducts the recipe's tracked bahan and can optionally add finished output to a tagged product's stock.

## ADDED Requirements

### Requirement: Standalone recipe form

The create/update form at `/cooking-recipe/form` SHALL show: a "Nama resep" text field, the bahan list as the primary content ("Bahan — untuk 1x masak", batch totals in the ingredient's own unit, editable and removable in place), an optional yield estimation editor, and an optional "Produk terkait" tag list. There is NO portion/mode selection: no Porsi/Bahan toggle, no per-product steppers, no BOM aggregation. Products are added as removable tag chips only.

#### Scenario: Form is input-only and product-free

- **WHEN** the user opens the create or update form
- **THEN** only the name field, the bahan list, the estimation editor, the product tags, and Simpan are shown — no output tables, no dish rows, no mode control

#### Scenario: Picked product becomes a tag

- **WHEN** the user picks a catalog product (from the list-page picker query or the in-form tag picker)
- **THEN** it appears as a removable tag chip (`tag-<productId>`) and is stored in the payload's `productIds` — no portions, no ingredient aggregation

#### Scenario: Recipe-level bahan lines

- **WHEN** the user adds an ingredient line ("Bahan — untuk 1x masak")
- **THEN** the line is attributable to the recipe as a whole (batch total), shown on the usage page's needs panel, deductible via "Sudah Dimasak" when tracked, and stored in the payload's `extraIngredients`

### Requirement: Yield estimation (optional)

The form SHALL let the user optionally mark one of the recipe's own bahan as the patokan — via a star icon button on its bahan row, never a full-inventory picker — and define its takaran per output unit (decimal). The estimation is stored in the payload as `estimation { anchorIngredientId, qtyPerUnit }`. The usage page SHALL derive the estimated yield by dividing the batch's patokan quantity by the takaran (rounded down, remainder shown); with no estimation configured, no estimate line is shown. The estimate is a HINT — the actual output is entered manually at cook time.

#### Scenario: Estimate from the batch anchor

- **WHEN** the recipe's bahan list contains 2.000 g ayam and the estimation is ayam @ 150 g/porsi
- **THEN** the usage page shows "≈ 13 porsi" (2000 ÷ 150, floor)

#### Scenario: No estimation configured

- **WHEN** the recipe has no patokan/takaran
- **THEN** the usage page shows no estimate line

#### Scenario: Patokan is marked on the bahan row

- **WHEN** the user taps the star icon on a bahan row
- **THEN** that row is marked as the patokan (only one at a time), the estimation editor appears for its takaran, and un-marking or removing that bahan clears the estimation; with no patokan marked the estimation section shows a hint instead

#### Scenario: Bahan rows are a compact grid

- **WHEN** the user views the bahan list in the form
- **THEN** each row shows: ingredient name, an anchor star icon button, an inline editable quantity input, the unit, and a remove button

### Requirement: Needs panel with cost, stock, and shortage

The usage page SHALL show the recipe's bahan list as one panel showing, per ingredient: total quantity with unit, estimated cost (the ingredient's latest recorded purchase price × quantity; shown as an explicit "—" when no price exists), current stock, and a shortage marker with explicit text ("KURANG") when need exceeds stock — never color alone. Untracked ingredients (e.g. air) SHALL show "tidak dipantau" instead of a stock figure and SHALL never be marked short.

#### Scenario: Cost without a recorded price

- **WHEN** an ingredient has no recorded purchase price
- **THEN** its cost cell SHALL show "—" and the total estimate SHALL sum only the priced ingredients

#### Scenario: Shortage is explicit

- **WHEN** the total need for an ingredient exceeds current stock
- **THEN** the line SHALL carry a visible text marker ("KURANG") in addition to any color styling

### Requirement: Sudah Dimasak deducts bahan and can bump product stock

A "Sudah Dimasak" action SHALL deduct stock for the recipe's tracked bahan lines via the existing stock-adjustment flow recorded with a visible reason ("Dimasak") so it appears in stock history. It SHALL require explicit confirmation listing the quantities to be deducted (untracked bahan are not deducted and not listed), SHALL allow stock to go negative with a warning, and SHALL NOT reset the recipe (it stays on the usage page). The confirmation SHALL additionally offer a per-tagged-product "update stok produk" input: a non-negative qty of finished output (e.g. "+18 pcs") to add to that product's stock. For a tagged product that is not stock-tracked, the dialog SHALL show a warning that tracking will be enabled ("belum dipantau — akan diaktifkan"); confirming enables tracking and applies the bump.

#### Scenario: Deduction scope

- **WHEN** the user confirms "Sudah Dimasak"
- **THEN** the recipe's tracked bahan stock changes (reason "Dimasak"), visible in stock history

#### Scenario: Cooking before restocking

- **WHEN** a bahan's stock is below the deducted amount
- **THEN** the deduction SHALL still be recorded and the resulting negative stock SHALL be visible with a warning in stock views

#### Scenario: Finished output bumps a tagged product

- **WHEN** the user enters 18 in the "update stok produk" field for a tracked tagged product and confirms
- **THEN** the product's stock increases by 18

#### Scenario: Untracked tagged product gets enabled

- **WHEN** the user enters an output qty for a tagged product that is not stock-tracked
- **THEN** the dialog warns that tracking will be enabled, and on confirm the product starts tracking and the stock is applied

### Requirement: Quick-create of missing ingredients

When adding a bahan, the user SHALL be able to create a brand-new ingredient from the picker (name, unit) without leaving the flow. The created ingredient SHALL be a real synced inventory ingredient with zero stock — connected to future goods receipts — not a free-text memo.

#### Scenario: New ingredient mid-flow

- **WHEN** the user searches for an ingredient that does not exist and chooses to create it
- **THEN** a mini-form captures name and unit, and on submit the ingredient exists in inventory (zero stock) and is attached to the recipe as a bahan line; its cost shows "—" until a goods receipt records a price

### Requirement: Saved cooking recipes

The user SHALL be able to save the recipe (name, bahan list, estimation, product tags) — stored in the synced `cooking_recipes` table (payload JSON) so they appear on the user's other devices and survive app-data resets. `/cooking-recipe` SHALL list saved recipes with deletion (soft delete, synced). Loading a saved recipe for update SHALL migrate legacy payloads (per-product portions/modes/anchors) into the standalone shape via `parseCookingPayload`: legacy `products[].productId` become `productIds` tags, legacy anchor fields become `estimation`; legacy fields are never re-emitted.

#### Scenario: Save and reload

- **WHEN** the user saves a recipe and later opens it
- **THEN** the usage page shows its bahan list, estimation, and tags; Update restores them into the form

#### Scenario: Deletion syncs

- **WHEN** the user deletes a saved cooking recipe
- **THEN** it disappears from the list on this device and on other devices after sync (soft delete)

#### Scenario: Legacy payload migration

- **WHEN** a saved recipe carries the retired payload shape (per-product `products` with `mode`/`anchorIngredientId`, recipe-level anchor fields)
- **THEN** `parseCookingPayload` SHALL expose it as the standalone shape (tags + estimation) without modifying the stored JSON

### Requirement: Placement and offline safety

The cooking-recipe entry at `/cooking-recipe` SHALL be reachable from the Home menu and SHALL list saved cooking recipes. The create action opens a picker to name the recipe (catalog product — pre-adding it as a tag — or a typed free-form name for an experiment); the picked name/productId are passed as query parameters to the form (`?mode=create&name=…&productId=…`). Opening a saved recipe goes to the usage page at `/cooking-recipe/:id`; its **Update** button opens the form at `/cooking-recipe/form?mode=update&id=…`. Deletion lives on the list. The pages SHALL run fully offline: reads come from synced local tables, writes (recipe saves, bahan deductions, product stock bumps) enqueue through the offline-first sync client, and the pages render sensibly with empty or partial data.

#### Scenario: List-first navigation

- **WHEN** the user opens `/cooking-recipe`
- **THEN** the saved cooking recipes are listed (name, saved date) with per-recipe delete; creating one opens the picker, opening one goes to the usage page

#### Scenario: Offline use

- **WHEN** the device is offline and the user saves a recipe, cooks a batch, and bumps a product's stock
- **THEN** all of it works from local data and syncs when connectivity returns
