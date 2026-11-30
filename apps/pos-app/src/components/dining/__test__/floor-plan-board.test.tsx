import { fireEvent, render, waitFor } from "@solidjs/testing-library";
import { afterEach, describe, expect, test, vi } from "vitest";

/**
 * FloorPlanBoard renders zones + tables from the dining db and reports
 * taps through onPick in both modes (board = operational surface,
 * select = read-only picker for the hold form — same component).
 */

const zones = [
  {
    id: "z-1",
    merchantId: "m",
    name: "Lantai 1",
    sortOrder: 0,
    x: 0,
    y: 0,
    width: 100,
    height: 50,
    deletedAt: null,
  },
  {
    id: "z-2",
    merchantId: "m",
    name: "Lantai 2",
    sortOrder: 1,
    x: 0,
    y: 50,
    width: 100,
    height: 50,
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
    seats: 4,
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
    seats: 2,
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
    seats: 2,
    x: 10,
    y: 60,
    sortOrder: 2,
    deletedAt: null,
  },
];

const board = new Map([
  [
    "t-1",
    {
      billRequested: false,
      tabCount: 2,
      tabs: [],
      totalMinorUnits: 300_000,
    },
  ],
  [
    "t-3",
    {
      billRequested: true,
      tabCount: 1,
      tabs: [],
      totalMinorUnits: 50_000,
    },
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

  test("renders zones, tables, and derived board status", async () => {
    const screen = render(() => <FloorPlanBoard mode="board" />);
    await waitFor(() => expect(screen.getByText("M1")).toBeTruthy());
    // zone name renders twice: filter tab + area tag
    expect(screen.getAllByText("Lantai 1").length).toBe(2);
    expect(screen.getAllByText("Lantai 2").length).toBe(2);
    // occupied table shows tab count + combined total (board resource
    // settles; NBSP from formatRupiah — match a normalized substring)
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
    // bill-requested table shows the flag
    await waitFor(() => expect(screen.getByText("Minta bill")).toBeTruthy());
    // empty table shows seats
    expect(screen.getByText("M2")).toBeTruthy();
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

  test("zone tab filters the canvas to one zone", async () => {
    const screen = render(() => <FloorPlanBoard mode="board" />);
    await waitFor(() => expect(screen.getByText("L1")).toBeTruthy());
    fireEvent.click(screen.getAllByText("Lantai 2")[0]);
    expect(screen.queryByText("M1")).toBeNull();
    expect(screen.getByText("L1")).toBeTruthy();
  });
});
