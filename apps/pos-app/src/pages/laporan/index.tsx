import { createSignal, Show } from "solid-js";
import { SubPageShell } from "~/components/layout/sub-page-shell/sub-page-shell";
import { useDrizzleQuery } from "~/lib/api/use-drizzle-query";
import {
  getCategoryBreakdown,
  getDailyOmzet,
  getDayOfWeekSales,
  getHourlyOmzet,
  getManagedCost,
  getPurchasesTotal,
  getSalesSummary,
  getTopItemsByCategory,
  getTopItemsTable,
  type PeriodRange,
} from "~/lib/reports/laporan";
import {
  customPeriod,
  type Period,
  rollingPeriod,
  todayPeriod,
} from "./period";
import { CustomRangeRow, PeriodSelect } from "./period-select";
import {
  CategoryDonuts,
  DailySalesArea,
  DayOfWeekSalesBar,
  HourlySalesArea,
  MethodDonut,
  SummaryCards,
  TopItemsByCategory,
  TopItemsTable,
} from "./sections";

/**
 * Laporan — a single Moka-style dashboard: summary cards, trend charts,
 * category donuts and the top-items table, all scoped to one shared period.
 * Queries key on the resolved range so period changes + baresync
 * invalidation re-fetch.
 */
export default function LaporanPage() {
  const [period, setPeriod] = createSignal<Period>(todayPeriod());
  /** Custom-range edit row is showing (in place of the select). */
  const [customEdit, setCustomEdit] = createSignal(false);

  const range = (): PeriodRange => {
    const p = period();
    return { from: p.from, to: p.to };
  };

  const summaryQuery = useDrizzleQuery(
    ["drizzle", "laporan", "summary", range],
    () => getSalesSummary(range())
  );
  const dailyQuery = useDrizzleQuery(
    ["drizzle", "laporan", "daily", range],
    () => getDailyOmzet(range())
  );
  const hourlyQuery = useDrizzleQuery(
    ["drizzle", "laporan", "hourly", range],
    () => getHourlyOmzet(range())
  );
  const dowQuery = useDrizzleQuery(["drizzle", "laporan", "dow", range], () =>
    getDayOfWeekSales(range())
  );
  const categoryQuery = useDrizzleQuery(
    ["drizzle", "laporan", "categories", range],
    () => getCategoryBreakdown(range())
  );
  const topByCategoryQuery = useDrizzleQuery(
    ["drizzle", "laporan", "top-by-category", range],
    () => getTopItemsByCategory(range())
  );
  const topTableQuery = useDrizzleQuery(
    ["drizzle", "laporan", "top-table", range],
    () => getTopItemsTable(range())
  );
  const managedCostQuery = useDrizzleQuery(
    ["drizzle", "laporan", "managed-cost", range],
    () => getManagedCost(range())
  );
  const purchasesQuery = useDrizzleQuery(
    ["drizzle", "laporan", "purchases", range],
    () => getPurchasesTotal(range())
  );

  return (
    <SubPageShell backHref="/" title="Laporan">
      <div class="flex flex-1 flex-col overflow-hidden">
        {/* Period control hugs the right at a sensible size. */}
        <div class="flex shrink-0 justify-end px-4 pt-4 lg:px-6">
          <Show
            fallback={
              <PeriodSelect
                onPickCustom={() => setCustomEdit(true)}
                onSelectPreset={(kind) => {
                  setCustomEdit(false);
                  setPeriod(
                    kind === "today"
                      ? todayPeriod()
                      : rollingPeriod(kind === "7d" ? 7 : 30)
                  );
                }}
                period={period()}
              />
            }
            when={customEdit() || period().kind === "custom"}
          >
            <CustomRangeRow
              class="w-full max-w-sm"
              from={period().from}
              onApply={(from, to) => setPeriod(customPeriod(from, to))}
              onReset={() => {
                setCustomEdit(false);
                setPeriod(todayPeriod());
              }}
              to={period().to}
            />
          </Show>
        </div>

        {/* Dashboard body scrolls; header + period stay pinned. */}
        <div class="scrollbar-none flex-1 overflow-y-auto px-4 pt-4 pb-6 lg:px-6">
          <div class="flex flex-col gap-4">
            <SummaryCards
              managedCost={managedCostQuery.data()}
              purchases={purchasesQuery.data()}
              summary={summaryQuery.data()}
            />

            <DailySalesArea days={dailyQuery.data() ?? []} />
            <HourlySalesArea hours={hourlyQuery.data() ?? []} />
            <DayOfWeekSalesBar dows={dowQuery.data() ?? []} />

            <CategoryDonuts rows={categoryQuery.data() ?? []} />

            <TopItemsByCategory groups={topByCategoryQuery.data() ?? []} />
            <TopItemsTable rows={topTableQuery.data() ?? []} />

            <MethodDonut summary={summaryQuery.data()} />
          </div>
        </div>
      </div>
    </SubPageShell>
  );
}
