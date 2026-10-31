# Tasks — add-laporan-reports

## 1. Foundation

- [x] 1.1 Add `@chartts/solid` + `@chartts/core` to `apps/pos-app/package.json` and install. Verify: `bun install` succeeds; `bunx tsc --noEmit -p tsconfig.json` stays clean.
- [x] 1.2 TDD: create `apps/pos-app/src/lib/reports/__test__/laporan.test.ts` against an in-memory drizzle DB — red tests for `getLaporanSummary` (omzet/count/items/byMethod over a seeded period; cancelled excluded; outlet filter; empty period; previous-period delta inputs). Verify: `bun run test src/lib/reports/` fails for the right reason.
- [x] 1.3 Implement `lib/reports/laporan.ts`: `getLaporanSummary`, `getDailyOmzet`, `getTopProducts`, `listPeriodOrders`, `listPeriodShifts` — explicit `from/to` ISO args, `status='completed'`, `deletedAt IS NULL`, outlet scope, `businessDate()` day boundaries. Verify: laporan tests green.
- [x] 1.4 TDD the remaining query functions (daily bucketing incl. timezone boundary case, top-products ranking cap 10, period orders list newest-first, period shifts incl. still-open shift without selisih). Verify: all `src/lib/reports/` tests green.

## 2. Screen shell

- [x] 2.1 TDD: `pages/laporan/__test__/index.test.tsx` — renders header, PeriodBar, three tabs; default period resolves to today's range and appears in query keys. Red first. Verify: test fails for the right reason.
- [x] 2.2 Implement `pages/laporan/index.tsx` shell: header (back → home, title "Laporan"), `PeriodBar`, `TabSwitcher`, shared `period` signal; register route in `routes.tsx` (`<Route component={LaporanPage} path="/laporan" />`). Verify: shell test green; `bunx tsc --noEmit` clean.
- [x] 2.3 TDD `PeriodBar` + `RangePickerSheet`: preset chips resolve concrete ranges; custom sheet normalizes end<start; active range text shows on chips when custom. Verify: tests green.
- [x] 2.4 Implement `PeriodBar` (chips + calendar button) and `RangePickerSheet` (bottom sheet, dual calendar, confirm). Verify: PeriodBar tests green.

## 3. Tabs

- [x] 3.1 TDD `SummaryTab`: omzet hero + delta label, stat chips, `DailyBars` receives `{labels, values}` from `getDailyOmzet`, method rows show totals + share, empty period renders "Belum ada data". Verify: red → implement → green.
- [x] 3.2 Implement `SummaryTab` incl. `DailyBars` (Chart.ts `BarChart`, SVG) and `MethodRows` (CSS bars). Verify: SummaryTab tests green.
- [x] 3.3 TDD `PenjualanTab`: top-10 ranked list from `getTopProducts`, transaction rows from `listPeriodOrders` (reuse existing transaction row component; cancelled marked), tap navigates to receipt. Verify: red → implement → green.
- [x] 3.4 Implement `PenjualanTab`. Verify: PenjualanTab tests green.
- [x] 3.5 TDD `KasTab`: shift rows (opener, open/close, modal awal, setoran, selisih chip color) grouped by day; headline sums closed shifts only; open shift listed without selisih; detail reuses shift-close summary component. Verify: red → implement → green.
- [x] 3.6 Implement `KasTab`. Verify: KasTab tests green.

## 4. Wiring & entry

- [x] 4.1 Point home menu "Laporan" href to `/laporan` in `pages/home/lib/data.ts`. Verify: grep shows single href; navigation works in dev.
- [x] 4.2 Sync-refresh check: with a completed order in period, invalidate via baresync data-changed path (or simulate) and confirm the active tab re-queries. Verify: manual or component test asserting refetch on store invalidation.

## 5. Quality gates

- [x] 5.1 Full suites green: `cd apps/pos-app && bun run test` and `bunx tsc --noEmit -p tsconfig.json`; lint clean via `bun x ultracite check apps/pos-app/src/pages/laporan apps/pos-app/src/lib/reports`. Verify: exit 0.
- [x] 5.2 If investigation logs were added (REPORT: domain): update `openspec/APP-LOGGING-DOCS.md` + `LOG_FILTER` in `logs/capture-adb-logcat.sh` in this change. Verify: prefix documented.
- [x] 5.3 On-device smoke (Task 7.2-style): rebuild APK, open Laporan from home, switch all periods and tabs, verify offline render + post-sync refresh. Verify: `bash logs/capture-adb-logcat.sh` capture shows no errors during the walk-through. (Owner-verified on device 2026-10-31: all sections render, period switch re-queries, charts OK.)
