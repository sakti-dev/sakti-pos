import {
  registerBar,
  registerComponent,
  registerCoreExtra,
  registerDoughnut,
  registerLine,
} from "@amad3v/solid-chart";
import { Filler } from "chart.js";
import datalabels from "chartjs-plugin-datalabels";

let registered = false;

/**
 * Register exactly what the laporan charts need (bundle-lean chart.js setup).
 * Idempotent — call at module load or component setup; only the first call
 * registers.
 */
export const registerLaporanCharts = (): void => {
  if (registered) {
    return;
  }
  registered = true;
  registerCoreExtra();
  registerBar();
  registerDoughnut();
  // Area charts (daily + hourly gross sales): line controller + filler.
  registerLine();
  registerComponent(Filler);
  registerComponent(datalabels);
};

/** Compact rupiah for axis ticks ("1,2 jt") — full format goes in tooltips. */
export const compactRupiah = (value: number): string =>
  new Intl.NumberFormat("id-ID", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);

/** Muted-blue canvas palette that reads well on the card background. */
export const BAR_FILL = "rgba(59, 130, 246, 0.75)";
export const BAR_BORDER = "rgb(37, 99, 235)";
export const DONUT_PALETTE = [
  "rgb(37, 99, 235)",
  "rgb(16, 185, 129)",
  "rgb(245, 158, 11)",
  "rgb(239, 68, 68)",
  "rgb(139, 92, 246)",
];
