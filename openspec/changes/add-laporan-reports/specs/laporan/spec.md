# Laporan Specification Delta

## ADDED Requirements

### Requirement: Laporan route and entry point

The system SHALL provide a Laporan (reports) screen at the `/laporan` route, reachable from the home menu. The home menu's existing "Laporan" entry SHALL point to `/laporan` (currently it points to `/transactions`).

#### Scenario: Opening Laporan from home

- **WHEN** a logged-in staff member taps the "Laporan" menu item on home
- **THEN** the Laporan screen SHALL open at `/laporan`

#### Scenario: Route access follows the current role policy

- **WHEN** any authenticated staff member navigates to `/laporan`
- **THEN** access SHALL follow the route-access policy in effect (all roles currently unlocked; when per-role restrictions return, Laporan SHALL follow whatever policy governs owner/supervisor analytics surfaces)

### Requirement: Period selection

The Laporan screen SHALL provide a single page-level period selector that scopes every tab. It SHALL offer presets "Hari ini", "7 hari", "30 hari" and a custom range via a calendar sheet (pick start date, pick end date, confirm).

#### Scenario: Preset selection

- **WHEN** the user selects a preset chip
- **THEN** the active period SHALL resolve to a concrete from/to range (Hari ini = start of today → now; 7/30 hari = now − N days → now) and every tab's data SHALL re-query for that range
- **AND** the default period on first open SHALL be "Hari ini"

#### Scenario: Custom range

- **WHEN** the user opens the range sheet, picks a start and end date, and confirms
- **THEN** the period SHALL become that range, preset chips SHALL deselect, and the chip row SHALL show the range text (e.g. "12 Okt – 18 Okt")

### Requirement: Ringkasan tab

The Ringkasan tab SHALL show, for the selected period: an omzet hero (hideable), transaction-count and item-count stat chips, an omzet-per-day bar chart, and a payment-method breakdown (label, total, proportional share bar).

#### Scenario: Summary figures

- **WHEN** the period contains completed orders
- **THEN** omzet SHALL equal the sum of completed-order totals (cancelled orders excluded), the transaction chip SHALL count completed orders, the item chip SHALL sum ordered quantities
- **AND** the method breakdown SHALL split omzet by payment method with each row showing total and share of period omzet

#### Scenario: Empty period

- **WHEN** the period contains no completed orders
- **THEN** the tab SHALL show "Belum ada data" states instead of zero-value charts

#### Scenario: Trend comparison

- **WHEN** summary figures are shown
- **THEN** omzet SHALL show a delta vs the immediately preceding equal-length period (↑/↓ %; "Baru" when previous had none and current has orders; "0%" when both are empty)

### Requirement: Penjualan tab

The Penjualan tab SHALL show top products (ranked list with quantity and omzet, top 10) and the period's completed-order transaction list. Tapping a transaction SHALL open its receipt.

#### Scenario: Top products

- **WHEN** the period contains order items
- **THEN** products SHALL be ranked by quantity with per-product omzet shown, ranked list capped at 10
- **WHEN** the period contains no order items
- **THEN** an empty state SHALL be shown

#### Scenario: Transaction list

- **WHEN** the period contains orders
- **THEN** orders SHALL be listed (order number, time, payment method, total) newest first, with cancelled orders visually marked and excluded from all totals
- **WHEN** a transaction is tapped
- **THEN** its receipt screen SHALL open

### Requirement: Kas tab

The Kas tab SHALL show a shift-centric cash-drawer audit for the period: one row per cash shift (opened by/at, closed at, modal awal, setoran, selisih color-coded), grouped by day, with a period headline of total setoran and total selisih. Wallet movements are out of scope — they remain in the Dompet screens.

#### Scenario: Shift list

- **WHEN** the period contains cash shifts
- **THEN** each shift row SHALL show who opened it, open/close times, modal awal, setoran, and selisih (short = red, over/zero = green/neutral); tapping a shift SHALL show its close summary detail
- **AND** the headline SHALL sum setoran and selisih across the period's closed shifts

#### Scenario: Open shift included

- **WHEN** the period contains a still-open shift
- **THEN** it SHALL be listed without selisih (marked as open), and excluded from the selisih headline

### Requirement: Local, offline-safe computation

All Laporan aggregates SHALL be computed locally from synced tables (`orders`, `order_items`, `cash_shifts`) scoped to the current outlet, with no new API endpoints. Data SHALL refresh on sync via the same invalidation mechanism used by the home dashboard queries.

#### Scenario: Outlet scoping

- **WHEN** an outlet context is active
- **THEN** all Laporan queries SHALL filter by the current outlet

#### Scenario: Offline behavior

- **WHEN** the device is offline
- **THEN** Laporan SHALL render from local data for the selected period without errors

#### Scenario: Day boundaries

- **WHEN** grouping by day or resolving "Hari ini"
- **THEN** boundaries SHALL use the device's local business timezone (consistent with order `businessDate`), not UTC
