# Laporan Specification Delta

## Purpose

A single-page reports dashboard for owners: sales metrics, trend charts, category breakdowns, and top-item analytics for a user-selected period — all computed locally from synced tables.

## ADDED Requirements

### Requirement: Laporan route and entry point

The system SHALL provide a Laporan (reports) screen at the `/laporan` route, reachable from the home menu. The home menu's existing "Laporan" entry SHALL point to `/laporan` (previously it pointed to `/transactions`).

#### Scenario: Opening Laporan from home

- **WHEN** a logged-in staff member taps the "Laporan" menu item on home
- **THEN** the Laporan screen SHALL open at `/laporan` using the standard sub-page layout (header with back navigation)

#### Scenario: Route access follows the current role policy

- **WHEN** any authenticated staff member navigates to `/laporan`
- **THEN** access SHALL follow the route-access policy in effect (all roles currently unlocked; when per-role restrictions return, Laporan SHALL follow whatever policy governs owner/supervisor analytics surfaces)

### Requirement: Period selection

The Laporan screen SHALL provide a single page-level period selector that scopes the entire dashboard. It SHALL render as a select-look trigger listing presets "Hari ini", "7 hari", "30 hari", and "Rentang tanggal kustom" in a drawer. Choosing a preset SHALL apply it immediately; choosing the custom option SHALL replace the trigger with start and end date inputs plus a reset control that returns the period to "Hari ini".

#### Scenario: Preset selection

- **WHEN** the user picks a preset in the drawer
- **THEN** the active period SHALL resolve to a concrete from/to range (Hari ini = start of today → now; 7/30 hari = midnight N−1 days ago → now) and every dashboard section SHALL re-query for that range
- **AND** the default period on first open SHALL be "Hari ini"

#### Scenario: Custom range

- **WHEN** the user picks "Rentang tanggal kustom" and sets a start and end date
- **THEN** the period SHALL become that range with the end date inclusive (its whole day counted), and the date inputs SHALL replace the select trigger
- **WHEN** the user taps the reset control
- **THEN** the period SHALL return to "Hari ini" and the select trigger SHALL reappear

### Requirement: Sales summary cards

The dashboard SHALL show metric cards for the selected period: Penjualan Kotor (gross, pre-discount item value), Penjualan Bersih (net, after discounts), Diskon, Transaksi (completed-order count), Rata-rata per Transaksi, Biaya Bahan (recipe-based ingredient cost), Laba Kotor (net − ingredient cost), and Margin Kotor.

#### Scenario: Summary figures

- **WHEN** the period contains completed orders
- **THEN** gross SHALL equal the pre-discount value of sold items, net SHALL equal sold-item subtotals (cancelled orders excluded), discounts SHALL be their difference, transactions SHALL count completed orders, and the average SHALL be net ÷ transactions
- **AND** the ingredient cost SHALL equal Σ (recipe quantity per unit × the ingredient's latest purchase price × quantity sold), and gross profit SHALL be net minus that cost

#### Scenario: Recipe coverage is disclosed

- **WHEN** some sold items have no recipe (or their ingredients have no recorded purchase price)
- **THEN** those items SHALL be excluded from the ingredient cost, and the Laba Kotor card SHALL state what percentage of net sales was cost-covered

#### Scenario: Empty period

- **WHEN** the period contains no completed orders
- **THEN** the cards SHALL show zero values (with margin "—") instead of fabricated figures

### Requirement: Trend charts

The dashboard SHALL visualize gross sales trends for the selected period as: a per-day area chart (one bucket per local business day), an hourly area chart (24 buckets), and a day-of-week column chart (Monday–Sunday, zero-filled).

#### Scenario: Daily trend

- **WHEN** the period contains completed orders
- **THEN** the daily area chart SHALL plot each day's gross sales in chronological order

#### Scenario: Hourly distribution

- **WHEN** the period contains completed orders
- **THEN** the hourly area chart SHALL plot gross sales per hour of day (0–23, local business time), exposing peak hours

### Requirement: Payment method breakdown

The dashboard SHALL show a donut chart splitting the period's completed-order totals by payment method, with a legend showing each method's label and amount.

#### Scenario: Method split

- **WHEN** the period contains completed orders
- **THEN** the donut SHALL split totals by payment method and the legend SHALL list each method with its amount; tapping a segment SHALL show its label and amount in an unclipped tooltip

### Requirement: Category breakdown

The dashboard SHALL show two donut charts over sold items grouped by product category: quantity sold (volume) and sales value. Items whose product has no category SHALL be grouped under "Tanpa kategori".

#### Scenario: Volume and sales views

- **WHEN** the period contains sold items
- **THEN** the volume donut SHALL show each category's share of total quantity and the sales donut SHALL show each category's share of sales value, with legends naming each category and its figure

### Requirement: Top items analytics

The dashboard SHALL show, per category, the top items by quantity sold (with quantity and sales value), and a summary table per item with quantity sold, gross sales, discounts, and net sales, sorted by net sales.

#### Scenario: Top items per category

- **WHEN** the period contains sold items
- **THEN** each category SHALL list its best-selling items (capped) with quantity and sales value
- **WHEN** the period contains no sold items
- **THEN** the section SHALL be omitted

#### Scenario: Items summary table

- **WHEN** the period contains sold items
- **THEN** the table SHALL list each item with quantity, gross sales, discounts, and net sales, ranked by net sales descending

### Requirement: Local, offline-safe computation

All Laporan aggregates SHALL be computed locally from synced tables (`orders`, `order_items`, `products`, `categories`, `product_ingredients`, `goods_receipt_lines`) scoped to the current outlet, with no new API endpoints. Data SHALL refresh on sync via the same invalidation mechanism used by the home dashboard queries.

#### Scenario: Outlet scoping

- **WHEN** an outlet context is active
- **THEN** all Laporan queries SHALL filter by the current outlet

#### Scenario: Offline behavior

- **WHEN** the device is offline
- **THEN** Laporan SHALL render from local data for the selected period without errors

#### Scenario: Day boundaries

- **WHEN** grouping by day or resolving "Hari ini"
- **THEN** boundaries SHALL use the device's local business timezone (consistent with order `businessDate`), not UTC
