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

export interface ChartPalette {
  /** Area wash under the line. */
  readonly area: string;
  /** Single-series bar/line color (canopy in light; brightened green in dark). */
  readonly bar: string;
  readonly barBorder: string;
  /** Categorical ramp for donuts, ordered for adjacent contrast. */
  readonly donut: string[];
  readonly grid: string;
  readonly line: string;
  /** Seam between donut segments (matches the surface the chart sits on). */
  readonly seam: string;
  /** Muted axis/legend text. */
  readonly text: string;
}

/*
 * Chart palette — Sakti POS "Apothecary Greenhouse" (DESIGN.md).
 *
 * Canopy carries single-series charts in light mode; dark mode brightens to
 * the lime/success family per the dark-theme rules. Donuts need a categorical
 * ramp, and the Single-Green Rule forbids inventing new greens — so the ramp
 * is built only from tokens that already exist in the system, ordered for
 * adjacent contrast: canopy/success → banner teal → lime → warning → sage →
 * info → stone.
 *
 * Values mirror theme.css tokens (canvas can't consume CSS vars); if a token
 * changes in theme.css, update the matching value here.
 */
export const chartPalette = (dark: boolean): ChartPalette =>
  dark
    ? {
        bar: "oklch(0.74 0.14 140)",
        barBorder: "oklch(0.74 0.14 140)",
        line: "oklch(0.74 0.14 140)",
        area: "oklch(0.74 0.14 140 / 0.16)",
        grid: "oklch(1 0 0 / 0.10)",
        text: "oklch(0.6671 0.0176 285.91)",
        seam: "oklch(0.2178 0 0)",
        donut: [
          "oklch(0.74 0.14 140)",
          "oklch(0.70 0.10 163)",
          "oklch(0.9356 0.1298 126.62)",
          "oklch(0.88 0.12 81)",
          "oklch(0.8264 0.0053 145.53)",
          "oklch(0.72 0.13 240)",
          "oklch(0.55 0 0)",
        ],
      }
    : {
        bar: "rgba(28, 58, 19, 0.82)",
        barBorder: "#1c3a13",
        line: "#1c3a13",
        area: "rgba(28, 58, 19, 0.13)",
        grid: "rgba(28, 58, 19, 0.10)",
        text: "#4b5640",
        seam: "#fcfcf7",
        donut: [
          "#1c3a13",
          "#0b5239",
          "#d3fa99",
          "#e6a817",
          "#c4c7c4",
          "#0284c7",
          "#eeeee9",
        ],
      };
