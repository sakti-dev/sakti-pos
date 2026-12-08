import { render, screen } from "@solidjs/testing-library";
import dayjs from "dayjs";
import { createSignal } from "solid-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Period } from "~/components/period-select/period";
import { customPeriod, todayPeriod } from "~/components/period-select/period";
import {
  CustomRangeRow,
  PeriodSelect,
} from "~/components/period-select/period-select";

const PERIODE_LABEL = /periode laporan/i;
const RANGE_1_20_OCT = /1 Oct.*20 Oct/;
const RESET = /reset/i;

describe("PeriodSelect", () => {
  it("renders a select-look trigger showing the active preset", () => {
    render(() => (
      <PeriodSelect
        onPickCustom={() => {}}
        onSelectPreset={() => {}}
        period={todayPeriod()}
      />
    ));

    const trigger = screen.getByRole("button", { name: PERIODE_LABEL });
    expect(trigger.textContent).toContain("Hari ini");
  });

  it("shows the date range as the trigger label for a custom period", () => {
    render(() => (
      <PeriodSelect
        onPickCustom={() => {}}
        onSelectPreset={() => {}}
        period={customPeriod(
          "2026-10-01T00:00:00.000Z",
          "2026-10-20T00:00:00.000Z"
        )}
      />
    ));

    const trigger = screen.getByRole("button", { name: PERIODE_LABEL });
    expect(trigger.textContent).toMatch(RANGE_1_20_OCT);
  });

  it("applies a preset from the drawer and closes it", async () => {
    const onSelectPreset = vi.fn();
    render(() => (
      <PeriodSelect
        onPickCustom={() => {}}
        onSelectPreset={onSelectPreset}
        period={todayPeriod()}
      />
    ));

    screen.getByRole("button", { name: PERIODE_LABEL }).click();
    // Drawer options appear.
    const seven = await vi.waitFor(() => {
      const el = screen.getByText("7 hari");
      el.click();
      return el;
    });
    expect(seven).toBeTruthy();
    expect(onSelectPreset).toHaveBeenCalledWith("7d");
  });

  it("requests custom mode when Rentang tanggal kustom is picked", async () => {
    const onPickCustom = vi.fn();
    render(() => (
      <PeriodSelect
        onPickCustom={onPickCustom}
        onSelectPreset={() => {}}
        period={todayPeriod()}
      />
    ));

    screen.getByRole("button", { name: PERIODE_LABEL }).click();
    await vi.waitFor(() => {
      screen.getByText("Rentang tanggal kustom").click();
    });
    expect(onPickCustom).toHaveBeenCalledTimes(1);
  });
});

describe("CustomRangeRow", () => {
  const iso = (date: string): string => `${date}T00:00:00.000Z`;

  const mountRow = (start: string, end: string) => {
    const [period, setPeriod] = createSignal<Period>(
      customPeriod(iso(start), iso(end))
    );
    const onApply = vi.fn((from: string, to: string) =>
      setPeriod(customPeriod(from, to))
    );
    const onReset = vi.fn();
    render(() => (
      <CustomRangeRow
        from={period().from}
        onApply={onApply}
        onReset={onReset}
        to={period().to}
      />
    ));
    return { onApply, onReset };
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders start and end date inputs pre-filled from the period", () => {
    mountRow("2026-10-01", "2026-10-20");

    const start = document.querySelector<HTMLInputElement>(
      'input[type="date"][aria-label="Tanggal mulai"]'
    );
    const end = document.querySelector<HTMLInputElement>(
      'input[type="date"][aria-label="Tanggal akhir"]'
    );
    expect(start?.value).toBe("2026-10-01");
    expect(end?.value).toBe("2026-10-20");
  });

  it("applies the range once both dates are valid (end inclusive)", async () => {
    const { onApply } = mountRow("2026-10-01", "2026-10-20");

    const start = document.querySelector<HTMLInputElement>(
      'input[type="date"][aria-label="Tanggal mulai"]'
    )!;
    start.value = "2026-10-05";
    start.dispatchEvent(new Event("input", { bubbles: true }));
    start.dispatchEvent(new Event("change", { bubbles: true }));

    await vi.waitFor(() => {
      expect(onApply).toHaveBeenCalledTimes(1);
    });
    const [from, to] = onApply.mock.calls[0] as [string, string];
    // `to` is an exclusive bound: picking end Oct 20 must include Oct 20's day.
    expect(Date.parse(to)).toBeGreaterThan(Date.parse("2026-10-20T12:00:00Z"));
    // From is local midnight of the picked start date.
    expect(from).toBe(dayjs("2026-10-05").startOf("day").toISOString());
  });

  it("resets to hari ini via the X button", () => {
    const { onReset } = mountRow("2026-10-01", "2026-10-20");

    screen.getByRole("button", { name: RESET }).click();
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});
