import { fireEvent, render, waitFor } from "@solidjs/testing-library";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

/**
 * Board redesign: one canvas per zone (switched via the zone picker
 * dialog), tables auto-fitted to the furthest position, status derived
 * from live tabs, themed table tokens. No seat spec anywhere.
 */

// ── matchMedia + ResizeObserver mocks (corvu dialog) ─────────────
class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", MockResizeObserver);

const mockMatchMedia = (query: string): MediaQueryList =>
  ({
    matches: true,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }) as unknown as MediaQueryList;

beforeEach(() => {
  vi.stubGlobal("matchMedia", mockMatchMedia);
});

const zones = [
  { id: "z-1", merchantId: "m", name: "Indoor", sortOrder: 0, deletedAt: null },
  {
    id: "z-2",
    merchantId: "m",
    name: "Lantai 2",
    sortOrder: 1,
    deletedAt: null,
  },
];

const tables = [
  {
    id: "t-1",
    merchantId: "m",
    zoneId: "z-1",
    label: "M1",
    shape: "circle",
    x: 10,
    y: 10,
    sortOrder: 0,
    deletedAt: null,
  },
  {
    id: "t-2",
    merchantId: "m",
    zoneId: "z-1",
    label: "M2",
    shape: "rect",
    x: 60,
    y: 10,
    sortOrder: 1,
    deletedAt: null,
  },
  {
    id: "t-3",
    merchantId: "m",
    zoneId: "z-2",
    label: "L1",
    shape: "circle",
    x: 10,
    y: 60,
    sortOrder: 2,
    deletedAt: null,
  },
];

const board = new Map([
  [
    "t-1",
    { billRequested: false, tabCount: 2, tabs: [], totalMinorUnits: 300_000 },
  ],
  [
    "t-3",
    { billRequested: true, tabCount: 1, tabs: [], totalMinorUnits: 50_000 },
  ],
]);

vi.mock("~/db/dining", () => ({
  listDiningZones: async () => zones,
  listDiningTables: async () => tables,
  getTableBoardState: async () => board,
}));

const { FloorPlanBoard } = await import("../floor-plan-board");

describe("FloorPlanBoard", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  test("renders the active zone with derived status", async () => {
    const screen = render(() => <FloorPlanBoard mode="board" />);
    await waitFor(() => expect(screen.getByText("M1")).toBeTruthy());
    // first zone is active — its tables only
    expect(screen.getByText("M2")).toBeTruthy();
    expect(screen.queryByText("L1")).toBeNull();
    // occupied table shows the combined multi-tab line
    await waitFor(() =>
      expect(
        screen.getByText((_content, element) =>
          Boolean(
            element?.textContent === "2 tab · Rp\u00A03.000" ||
              element?.textContent === "2 tab · Rp 3.000"
          )
        )
      ).toBeTruthy()
    );
  });

  test("select mode reports the tapped table", async () => {
    const onPick = vi.fn();
    const screen = render(() => (
      <FloorPlanBoard mode="select" onPick={onPick} />
    ));
    await waitFor(() => expect(screen.getByText("M2")).toBeTruthy());
    fireEvent.click(screen.getByText("M2"));
    expect(onPick).toHaveBeenCalledWith("t-2");
  });

  test("zone switcher swaps the canvas to the picked zone", async () => {
    const screen = render(() => <FloorPlanBoard mode="board" />);
    await waitFor(() => expect(screen.getByText("M1")).toBeTruthy());

    fireEvent.click(screen.getByTestId("zone-switcher"));
    const row = document.body.querySelector(
      '[data-testid="zone-picker-row-z-2"]'
    );
    expect(row).toBeTruthy();
    fireEvent.click(row as HTMLElement);

    await waitFor(() => expect(screen.getByText("L1")).toBeTruthy());
    expect(screen.queryByText("M1")).toBeNull();
    // bill-requested table in this zone shows its flag
    await waitFor(() => expect(screen.getByText("Minta bill")).toBeTruthy());
  });
});
