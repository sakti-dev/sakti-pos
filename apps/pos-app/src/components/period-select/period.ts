import dayjs from "dayjs";

/**
 * Period presets for date-scoped views (Laporan, Dompet, Arus Kas).
 * Each resolves to a concrete half-open [from, to) ISO window; custom
 * ranges come from the date inputs.
 */
export type PeriodKind = "today" | "7d" | "30d" | "custom";

export interface Period {
  readonly from: string;
  readonly kind: PeriodKind;
  readonly to: string;
}

const dayWindow = (days: number): Period => {
  const to = dayjs();
  // Snap `from` to local start-of-day so "Hari ini" covers the whole
  // current day (not just since the screen was opened); "7/30 hari"
  // start at midnight N-1 days ago. `to` is now — entries added while
  // the screen is open are picked up on the next invalidation.
  const from =
    days === 1
      ? to.startOf("day")
      : to.subtract(days - 1, "day").startOf("day");
  let kind: PeriodKind = "30d";
  if (days === 1) {
    kind = "today";
  } else if (days === 7) {
    kind = "7d";
  }
  return {
    kind,
    from: from.toISOString(),
    to: to.toISOString(),
  };
};

export const todayPeriod = (): Period => dayWindow(1);
export const rollingPeriod = (days: 7 | 30): Period => dayWindow(days);

export const customPeriod = (from: string, to: string): Period => ({
  kind: "custom",
  from,
  to,
});

/** Label for the custom chip slot when a custom range is active. */
export const rangeLabel = (from: string, to: string): string =>
  `${dayjs(from).format("D MMM")} – ${dayjs(to).format("D MMM")}`;

/** ISO datetime → the YYYY-MM-DD a native date input expects. */
export const dateInputValue = (iso: string): string =>
  dayjs(iso).format("YYYY-MM-DD");

/**
 * Date-input values → a Period. The user's end date is inclusive, but the
 * query window's `to` is exclusive — so `to` becomes midnight after the
 * end date.
 */
export const periodFromDateInputs = (
  startDate: string,
  endDate: string
): Period | null => {
  if (!(startDate && endDate)) {
    return null;
  }
  const end = dayjs(endDate);
  const start = dayjs(startDate);
  if (!(end.isValid() && start.isValid()) || end.isBefore(start)) {
    return null;
  }
  return {
    kind: "custom",
    from: start.startOf("day").toISOString(),
    to: end.add(1, "day").startOf("day").toISOString(),
  };
};
