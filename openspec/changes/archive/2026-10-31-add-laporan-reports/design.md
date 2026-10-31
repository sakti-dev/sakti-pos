# Design — add-laporan-reports

## Context

All data Laporan needs is already synced offline-first to the device: `orders` (status, paymentMethod, totalMinorUnits, outletId, createdAt, cancelledAt), `order_items` (productId/name snapshot, qty, price), `cash_shifts` (opened/closed by/at, modal awal, setoran, selisih). The home dashboard already computes today's stats via `getTodayOrderStats()` with the `useDrizzleQuery` + baresync `["drizzle", …]` invalidation pattern; Laporan reuses that pattern with period parameters in query keys. There is no existing dashboard page in the app despite the `dashboard` spec — its role-restricted route was never built; Laporan is the analytics surface and inherits the currently-unlocked role policy.

## Goals / Non-Goals

**Goals**
- One screen, three tabs, one shared period state, all computed locally.
- Same offline/refresh guarantees as the rest of the app (works offline, refreshes on sync).
- Chart rendering with Chart.ts (`@chartts/solid`) for the only real chart; styled lists for pseudo-charts.

**Non-Goals**
- Export/share (PDF/CSV), per-staff performance, category-level charts, profit margins — later.
- Any wallet/wallet-ledger reporting (lives in Dompet, by design).
- Server-side aggregation or new API endpoints.
- Re-introducing role gates (deferred repo-wide; see `roles.ts`).

## Decisions

### D1: Chart library — Chart.ts (`@chartts/solid@0.1.6` + `@chartts/core`)
Verified before proposal: real ESM + d.ts on npm, zero runtime deps, ~8kb core, Solid-native wrapper (`onMount` create / `createEffect` on data / `onCleanup` destroy — fits `useDrizzleQuery` reactivity). Data shape `{ labels, series: [{ name, values }] }`. SVG renderer default (accessible, styleable via CSS vars).
*Alternatives:* Chart.js (React-centric wrappers, larger), custom SVG bars (fine for one chart but a maintenance dead-end as charts grow), Recharts (React-only).
*Usage:* only Ringkasan's `DailyBars` uses `<BarChart>`. Method breakdown and Top Products are CSS/flex proportional bars — they are lists, not charts; feeding them through a chart lib adds bundle for no gain.

### D2: One query module — `lib/reports/laporan.ts`
Pure DB functions, no Solid imports, fully unit-testable:
- `getLaporanSummary({from, to})` → omzet, counts, byMethod, previous-period delta inputs
- `getDailyOmzet({from, to})` → `{labels, values}` day buckets
- `getTopProducts({from, to, limit=10})`
- `listPeriodOrders({from, to})`
- `listPeriodShifts({from, to})`
All take explicit `from/to` ISO strings (caller resolves presets/custom into concrete ranges — keeps functions dumb and testable) and filter `status = 'completed'`, `deletedAt IS NULL`, current outlet. Day boundaries via the existing `businessDate()` convention (local, not UTC).
Tests: bun test with an in-memory drizzle DB, table-driven period cases (empty period, cancelled exclusion, outlet filter, day bucketing).

### D3: Period state lives in the page root
`period: { kind: 'today'|'7d'|'30d'|'custom', from: Date, to: Date }` as a single signal in `pages/laporan/index.tsx`; `PeriodBar` writes, tabs read. Query keys embed the resolved ISO range so baresync invalidation + period changes both trigger re-query: `["drizzle","laporan","summary",fromIso,toIso]`.
*Alternative considered:* per-tab period state — rejected (state duplication, tabs could disagree).

### D4: Route + entry
`routes.tsx`: import + `<Route component={LaporanPage} path="/laporan" />` (project pattern is eager imports, no lazy). Home menu `data.ts`: the "Laporan" row's href moves `/transactions` → `/laporan`. `canAccessRoute` needs no change (currently `return true`).

### D5: Kas tab reuses shift-close data shapes
`listPeriodShifts` returns rows shaped like the existing shift-close summary; the detail view reuses that summary's presentational component. Selisih formatting comes from the existing `computeDifferenceMinorUnits` helpers — one source of truth for the short/over calculation.

## Risks / Trade-offs

- [Chart.ts is young (0.1.x)] → wrapper is thin; if it breaks, `DailyBars` is one isolated component that can fall back to CSS bars without touching queries or tabs.
- [30-day queries over large order volumes on device SQLite] → aggregate queries are indexed by createdAt/outlet (existing indexes); worst case is a period query on one outlet — acceptable; revisit with materialized day-buckets only if measured slow.
- [Custom range with end < start] → RangePickerSheet normalizes (min/max swap) before confirming.
- [Timezone drift between device and `businessDate()` convention] → reuse `businessDate()`, do not invent a second day-boundary rule.

## Migration Plan

Purely additive: new route, new page dir, new query module, one href change, two npm deps. No schema/sync/API changes. Rollback = revert commit.

**Open Questions**

- ~~Donut chart for method split~~ — resolved: **DonutChart implemented** (user feedback: page felt chart-poor with only 1 chart; final layout has 3 real charts — daily bars, method donut, top-products horizontal bars — via direct `@chartts/core` mounting in `use-chart.ts`).
