# Proposal

## Why

Owners and supervisors currently have no way to review business performance inside the app. The home dashboard shows only today's headline total; anything beyond that (yesterday, last week, best sellers, cash-drawer discrepancies) requires reading raw transaction rows. A Laporan (reports) screen closes this gap using data that is already synced offline-first to the device — no new API surface needed.

## What Changes

- Add a new `/laporan` route (entry via a home menu card) with a page-level period filter: presets (Hari ini / 7 hari / 30 hari) plus a custom date-range picker.
- Three tabs on one screen:
  - **Ringkasan** — omzet hero (with hide toggle), transaction/item stat chips, omzet-per-day bar chart (Chart.ts `BarChart`), payment-method breakdown rows.
  - **Penjualan** — top products (ranked, qty + omzet) and the period's transaction list (reuses existing transaction row components; tap opens receipt).
  - **Kas** — per-shift audit list (opened by/at, modal awal, setoran, selisih color-coded) with period headline (total setoran, total selisih). Wallet movements stay in Dompet; this tab is shift-centric drawer accountability only.
- New local query module `lib/reports/laporan.ts` computing period-scoped aggregates from `orders`, `order_items`, `cash_shifts` via the existing `useDrizzleQuery` + baresync invalidation pattern (offline-safe, refreshes on sync).
- Add `@chartts/solid` (+ `@chartts/core`) dependency for the daily bar chart. CSS/flex is used for pseudo-charts (share bars, ranked lists) — the chart library is only used for real charts.
- Route-access note: all roles can currently reach all routes (role restrictions deferred), so Laporan inherits that open state; no new role gate is introduced.

## Capabilities

### New Capabilities
- `laporan`: The reports screen — period-filtered business reporting (summary, sales, cash-drawer audit) computed locally from synced data.

### Modified Capabilities

- `dashboard`: Home menu gains a Laporan entry point (menu content change is spec-level for the dashboard's navigation requirement).

## Impact

- **Code (new):** `apps/pos-app/src/pages/laporan/` (index + tab components + period bar/range sheet), `apps/pos-app/src/lib/reports/laporan.ts` (+ tests).
- **Code (touched):** `apps/pos-app/src/routes.tsx` (new route), home menu component (new entry card).
- **Dependencies:** `@chartts/solid`, `@chartts/core` (MIT, ~8kb core, zero runtime deps beyond solid-js peer).
- **Data:** read-only over existing synced tables (`orders`, `order_items`, `cash_shifts`); no schema, sync, or API changes.
- **Logging:** new `REPORT:` log domain if investigation logs are needed (must be added to `openspec/APP-LOGGING-DOCS.md` and `LOG_FILTER` in the same change, per repo rules).
