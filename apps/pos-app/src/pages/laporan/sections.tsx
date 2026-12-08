import { Bar, Doughnut, Line } from "@amad3v/solid-chart";
import { useColorMode } from "@kobalte/core";
import type {
  Chart,
  ChartData as ChartJsData,
  ChartOptions,
  LegendItem,
  TooltipModel,
} from "chart.js";
import { For, Show } from "solid-js";
import type {
  CashExpenses,
  CategoryBreakdownRow,
  DailyOmzetPoint,
  DayOfWeekPoint,
  HourlyOmzetPoint,
  SalesSummary,
  TopItemGroup,
  TopItemTableRow,
} from "~/lib/reports/laporan";
import { formatRupiah } from "~/lib/utils";
import {
  chartPalette,
  compactRupiah,
  registerLaporanCharts,
} from "./chart-config";

registerLaporanCharts();

/* ── Shared bits ─────────────────────────────────────────────────── */

export const SectionCard = (props: {
  readonly children: import("solid-js").JSX.Element;
  readonly title: string;
}) => (
  <section class="min-w-0 overflow-hidden rounded-2xl border border-border bg-card p-4">
    <h2 class="mb-3 font-semibold text-caption-sm text-muted-foreground uppercase tracking-[0.14em]">
      {props.title}
    </h2>
    {props.children}
  </section>
);

const MONTHS_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];
const DAY_LABELS_ID = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

/** "2026-10-30" → "30 Okt" */
const formatDayLabel = (iso: string): string => {
  const [, m, d] = iso.split("-");
  return `${Number(d)} ${MONTHS_ID[Number(m) - 1] ?? m}`;
};

const METHOD_LABELS: Record<string, string> = {
  cash: "Tunai",
  qris: "QRIS",
  qris_static: "QRIS",
};

/** Theme-aware chart palette — reactive to the color-mode signal. */
const usePalette = () => {
  const { colorMode } = useColorMode();
  return () => chartPalette(colorMode() === "dark");
};

/* ── 1. Summary cards ────────────────────────────────────────────── */

const MetricCard = (props: {
  readonly label: string;
  readonly subtext?: string;
  readonly value: string;
}) => (
  <div class="rounded-2xl border border-border bg-card p-4">
    <div class="text-caption-sm text-muted-foreground">{props.label}</div>
    <div class="mt-1 font-semibold text-body-lg tabular-nums">
      {props.value}
    </div>
    <Show when={props.subtext}>
      <div class="mt-0.5 text-caption-sm text-muted-foreground">
        {props.subtext}
      </div>
    </Show>
  </div>
);

const EXPENSE_CATEGORY_LABEL: Record<string, string> = {
  lainnya: "Lainnya",
  modal: "Modal",
  operasional: "Operasional",
  supplier: "Supplier",
};

export const SummaryCards = (props: {
  readonly expenses: CashExpenses | undefined;
  readonly summary: SalesSummary | undefined;
}) => {
  const s = () => props.summary;
  const pengeluaran = () => props.expenses?.totalMinorUnits ?? 0;
  const net = () => s()?.netMinorUnits ?? 0;
  const laba = () => net() - pengeluaran();

  const marginText = () => {
    if (net() <= 0) {
      return "—";
    }
    return `${((laba() / net()) * 100).toFixed(2)}%`;
  };

  /** Largest expense category for the subtext ("Supplier: Rp 1,2 jt"). */
  const topCategoryText = () => {
    const byCategory = props.expenses?.byCategory ?? {};
    const top = Object.entries(byCategory).sort((a, b) => b[1] - a[1])[0];
    if (!top || top[1] <= 0) {
      return;
    }
    return `${EXPENSE_CATEGORY_LABEL[top[0]] ?? top[0]}: ${formatRupiah(top[1] / 100)}`;
  };

  return (
    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <MetricCard
        label="Penjualan Kotor"
        value={formatRupiah((s()?.grossMinorUnits ?? 0) / 100)}
      />
      <MetricCard label="Penjualan Bersih" value={formatRupiah(net() / 100)} />
      <MetricCard
        label="Diskon"
        value={formatRupiah((s()?.discountsMinorUnits ?? 0) / 100)}
      />
      <MetricCard label="Transaksi" value={String(s()?.transactions ?? 0)} />
      <MetricCard
        label="Rata-rata / Transaksi"
        value={formatRupiah((s()?.avgNetMinorUnits ?? 0) / 100)}
      />
      <MetricCard
        label="Pengeluaran"
        subtext={topCategoryText()}
        value={formatRupiah(pengeluaran() / 100)}
      />
      <MetricCard
        label="Laba Bersih"
        subtext={
          pengeluaran() > 0 ? "penjualan bersih − pengeluaran" : undefined
        }
        value={formatRupiah(laba() / 100)}
      />
      <MetricCard label="Margin Bersih" value={marginText()} />
    </div>
  );
};

/* ── 2. Daily gross sales (area) ─────────────────────────────────── */

export const DailySalesArea = (props: { readonly days: DailyOmzetPoint[] }) => {
  const palette = usePalette();

  const data = (): ChartJsData<"line"> => ({
    labels: props.days.map((d) => formatDayLabel(d.label)),
    datasets: [
      {
        label: "Penjualan Kotor",
        data: props.days.map((d) => d.omzetMinorUnits / 100),
        borderColor: palette().line,
        backgroundColor: palette().area,
        fill: true,
        tension: 0.35,
        pointRadius: 2,
      },
    ],
  });

  const options = (): ChartOptions<"line"> => ({
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: { label: (item) => formatRupiah(Number(item.parsed.y)) },
      },
      datalabels: { display: false },
    },
    scales: {
      x: { grid: { display: false } },
      y: {
        grid: { color: palette().grid },
        ticks: { callback: (v) => compactRupiah(Number(v)) },
        beginAtZero: true,
      },
    },
  });

  return (
    <Show fallback={null} when={props.days.length > 0}>
      <SectionCard title="Penjualan kotor per hari">
        <div class="h-[220px]">
          <Line data={data()} options={options()} />
        </div>
      </SectionCard>
    </Show>
  );
};

/* ── 3. Day-of-week gross sales (bar) ────────────────────────────── */

export const DayOfWeekSalesBar = (props: {
  readonly dows: DayOfWeekPoint[];
}) => {
  const palette = usePalette();
  const sorted = () => [...props.dows].sort((a, b) => a.dow - b.dow);

  const data = (): ChartJsData<"bar"> => ({
    labels: sorted().map((d) => DAY_LABELS_ID[d.dow]),
    datasets: [
      {
        label: "Penjualan Kotor",
        data: sorted().map((d) => d.omzetMinorUnits / 100),
        backgroundColor: palette().bar,
        borderColor: palette().barBorder,
        borderWidth: 1,
        borderRadius: 6,
        maxBarThickness: 36,
      },
    ],
  });

  const options = (): ChartOptions<"bar"> => ({
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: { label: (item) => formatRupiah(Number(item.parsed.y)) },
      },
      datalabels: { display: false },
    },
    scales: {
      x: { grid: { display: false } },
      y: {
        grid: { color: palette().grid },
        ticks: { callback: (v) => compactRupiah(Number(v)) },
        beginAtZero: true,
      },
    },
  });

  return (
    <Show fallback={null} when={props.dows.length > 0}>
      <SectionCard title="Penjualan kotor per hari dalam seminggu">
        <div class="h-[200px]">
          <Bar data={data()} options={options()} />
        </div>
      </SectionCard>
    </Show>
  );
};

/* ── 4. Hourly gross sales (area) ────────────────────────────────── */

export const HourlySalesArea = (props: {
  readonly hours: HourlyOmzetPoint[];
}) => {
  const palette = usePalette();

  const data = (): ChartJsData<"line"> => ({
    labels: props.hours.map((h) => `${h.hour}`.padStart(2, "0")),
    datasets: [
      {
        label: "Penjualan Kotor",
        data: props.hours.map((h) => h.omzetMinorUnits / 100),
        borderColor: palette().line,
        backgroundColor: palette().area,
        fill: true,
        tension: 0.35,
        pointRadius: 0,
      },
    ],
  });

  const options = (): ChartOptions<"line"> => ({
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: { label: (item) => formatRupiah(Number(item.parsed.y)) },
      },
      datalabels: { display: false },
    },
    scales: {
      x: { grid: { display: false } },
      y: {
        grid: { color: palette().grid },
        ticks: { callback: (v) => compactRupiah(Number(v)) },
        beginAtZero: true,
      },
    },
  });

  return (
    <SectionCard title="Penjualan kotor per jam">
      <div class="h-[200px]">
        <Line data={data()} options={options()} />
      </div>
    </SectionCard>
  );
};

/* ── 5. Metode pembayaran donut (kept from v1) ───────────────────── */

export interface ExternalTooltipContext {
  readonly chart: Chart;
  readonly tooltip: TooltipModel<"doughnut">;
}

/** Shared external (HTML) tooltip for donuts — canvas tooltips get clipped. */
export const donutExternalTooltip = (context: ExternalTooltipContext): void => {
  const parent = context.chart.canvas.parentNode;
  if (!(parent instanceof HTMLElement)) {
    return;
  }

  let el = parent.querySelector<HTMLElement>(".donut-tooltip");
  if (!el) {
    el = document.createElement("div");
    el.className = "donut-tooltip";
    el.style.cssText = [
      "position:absolute",
      "pointer-events:none",
      "opacity:0",
      "transition:opacity 0.1s",
      "background:rgba(20,43,14,0.92)",
      "color:#ffffff",
      "padding:6px 10px",
      "border-radius:8px",
      "font-size:12px",
      "font-weight:600",
      "white-space:nowrap",
      "z-index:30",
      "transform:translate(-50%,-120%)",
    ].join(";");
    parent.style.position = "relative";
    parent.appendChild(el);
  }

  if (context.tooltip.opacity === 0) {
    el.style.opacity = "0";
    return;
  }

  el.textContent = context.tooltip.body.flatMap((b) => b.lines).join(" · ");
  el.style.left = `${context.tooltip.caretX}px`;
  el.style.top = `${context.tooltip.caretY}px`;
  el.style.opacity = "1";
};

interface DonutLegendLabels {
  boxHeight: number;
  boxWidth: number;
  color: string;
  font: { size: number; weight: number };
  generateLabels: (chart: Chart) => LegendItem[];
  padding: number;
  pointStyle: "circle";
  usePointStyle: boolean;
}

const donutLegendOptions = (
  text: string,
  amountFor: (index: number) => string
): DonutLegendLabels => ({
  usePointStyle: true,
  pointStyle: "circle",
  boxWidth: 8,
  boxHeight: 8,
  padding: 12,
  color: text,
  font: { size: 12, weight: 500 },
  generateLabels: (chart: Chart) => {
    const ds = chart.data.datasets[0];
    return (chart.data.labels ?? []).map((label, i) => {
      const fill = (ds?.backgroundColor as string[] | undefined)?.[i];
      return {
        text: `${String(label)} · ${amountFor(i)}`,
        fillStyle: fill,
        strokeStyle: fill,
        pointStyle: "circle",
        fontColor: text,
        index: i,
      };
    });
  },
});

export const MethodDonut = (props: {
  readonly summary: SalesSummary | undefined;
}) => {
  const palette = usePalette();

  const rows = () => {
    const byMethod = props.summary?.byMethod ?? {};
    return Object.entries(byMethod).map(([method, minor]) => ({
      label: METHOD_LABELS[method] ?? method,
      minor,
    }));
  };

  const data = (): ChartJsData<"doughnut"> => ({
    labels: rows().map((r) => r.label),
    datasets: [
      {
        data: rows().map((r) => r.minor / 100),
        backgroundColor: palette().donut,
        borderColor: palette().seam,
        borderWidth: 2,
      },
    ],
  });

  const options = (): ChartOptions<"doughnut"> => ({
    responsive: true,
    maintainAspectRatio: false,
    cutout: "62%",
    plugins: {
      legend: {
        display: true,
        position: "right",
        onClick: () => {},
        labels: donutLegendOptions(palette().text, (i) =>
          formatRupiah((rows()[i]?.minor ?? 0) / 100)
        ),
      },
      tooltip: {
        enabled: false,
        position: "nearest",
        external: donutExternalTooltip,
        callbacks: {
          label: (item) =>
            `${item.label}: ${formatRupiah(Number(item.parsed))}`,
        },
      },
      datalabels: { display: false },
    },
  });

  return (
    <Show fallback={null} when={rows().length > 0}>
      <SectionCard title="Metode pembayaran">
        <div class="scrollbar-none overflow-x-auto">
          <div class="h-[160px] min-w-[340px]">
            <Doughnut data={data()} options={options()} />
          </div>
        </div>
      </SectionCard>
    </Show>
  );
};

/* ── 6+7. Category donuts (volume + sales) ───────────────────────── */

const CategoryDonut = (props: {
  readonly metric: "quantity" | "sales";
  readonly rows: CategoryBreakdownRow[];
  readonly title: string;
}) => {
  const palette = usePalette();

  const data = (): ChartJsData<"doughnut"> => ({
    labels: props.rows.map((r) => r.name),
    datasets: [
      {
        data:
          props.metric === "quantity"
            ? props.rows.map((r) => r.quantity)
            : props.rows.map((r) => r.salesMinorUnits / 100),
        backgroundColor: palette().donut,
        borderColor: palette().seam,
        borderWidth: 2,
      },
    ],
  });

  const options = (): ChartOptions<"doughnut"> => ({
    responsive: true,
    maintainAspectRatio: false,
    cutout: "62%",
    plugins: {
      legend: {
        display: true,
        position: "right",
        onClick: () => {},
        labels: donutLegendOptions(palette().text, (i) =>
          props.metric === "quantity"
            ? `${props.rows[i]?.quantity ?? 0} item`
            : formatRupiah((props.rows[i]?.salesMinorUnits ?? 0) / 100)
        ),
      },
      tooltip: {
        enabled: false,
        position: "nearest",
        external: donutExternalTooltip,
        callbacks: {
          label: (item) =>
            props.metric === "quantity"
              ? `${item.label}: ${Number(item.parsed)} item`
              : `${item.label}: ${formatRupiah(Number(item.parsed))}`,
        },
      },
      datalabels: { display: false },
    },
  });

  return (
    <Show fallback={null} when={props.rows.length > 0}>
      <SectionCard title={props.title}>
        <div class="scrollbar-none overflow-x-auto">
          <div class="h-[160px] min-w-[340px]">
            <Doughnut data={data()} options={options()} />
          </div>
        </div>
      </SectionCard>
    </Show>
  );
};

export const CategoryDonuts = (props: {
  readonly rows: CategoryBreakdownRow[];
}) => (
  <div class="grid gap-4 lg:grid-cols-2">
    <CategoryDonut
      metric="quantity"
      rows={props.rows}
      title="Kategori by volume"
    />
    <CategoryDonut metric="sales" rows={props.rows} title="Kategori by sales" />
  </div>
);

/* ── 8. Top items by category (small multiples) ──────────────────── */

export const TopItemsByCategory = (props: {
  readonly groups: TopItemGroup[];
}) => (
  <Show fallback={null} when={props.groups.length > 0}>
    <SectionCard title="Produk terlaris per kategori">
      <div class="grid gap-4 sm:grid-cols-2">
        <For each={props.groups}>
          {(group) => (
            <div class="rounded-xl border border-border p-3">
              <div class="mb-2 font-medium text-caption-sm text-muted-foreground">
                {group.categoryName}
              </div>
              <ol class="flex flex-col gap-1.5">
                <For each={group.items}>
                  {(item) => (
                    <li class="flex items-center justify-between gap-3">
                      <span class="min-w-0 flex-1 truncate text-caption-sm text-foreground">
                        {item.productName}
                      </span>
                      <span class="shrink-0 font-medium text-caption-sm tabular-nums">
                        {item.quantity}x ·{" "}
                        {formatRupiah(item.salesMinorUnits / 100)}
                      </span>
                    </li>
                  )}
                </For>
              </ol>
            </div>
          )}
        </For>
      </div>
    </SectionCard>
  </Show>
);

/* ── 9. Top items table ──────────────────────────────────────────── */

export const TopItemsTable = (props: { readonly rows: TopItemTableRow[] }) => (
  <Show fallback={null} when={props.rows.length > 0}>
    <SectionCard title="Ringkasan produk terlaris">
      <div class="overflow-x-auto">
        <table class="w-full text-caption-sm">
          <thead>
            <tr class="border-border border-b text-left text-muted-foreground">
              <th class="py-2 pr-3 font-medium">Item</th>
              <th class="py-2 pr-3 text-right font-medium">Terjual</th>
              <th class="py-2 pr-3 text-right font-medium">Penjualan Kotor</th>
              <th class="py-2 pr-3 text-right font-medium">Diskon</th>
              <th class="py-2 text-right font-medium">Penjualan Bersih</th>
            </tr>
          </thead>
          <tbody>
            <For each={props.rows}>
              {(row) => (
                <tr class="border-border border-b last:border-b-0">
                  <td class="max-w-[160px] truncate py-2 pr-3 text-foreground">
                    {row.productName}
                  </td>
                  <td class="py-2 pr-3 text-right tabular-nums">
                    {row.quantity}
                  </td>
                  <td class="py-2 pr-3 text-right tabular-nums">
                    {formatRupiah(row.grossMinorUnits / 100)}
                  </td>
                  <td class="py-2 pr-3 text-right tabular-nums">
                    {formatRupiah(row.discountsMinorUnits / 100)}
                  </td>
                  <td class="py-2 text-right font-medium tabular-nums">
                    {formatRupiah(row.netMinorUnits / 100)}
                  </td>
                </tr>
              )}
            </For>
          </tbody>
        </table>
      </div>
    </SectionCard>
  </Show>
);
