import { fireEvent, render, waitFor } from "@solidjs/testing-library";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

/**
 * Editor redesign: 1 canvas = 1 zone. Zone create/switch/delete lives in
 * the header ZonePickerDialog (trash = cascade delete behind a confirm);
 * the canvas holds only the active zone's tables; no seat spec anywhere.
 * Drag/zoom gesture math stays device-side — the tests pin the data flow.
 */

const savedZones = [
  { id: "z-1", merchantId: "m", name: "Indoor", sortOrder: 0, deletedAt: null },
];
const savedTables = [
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
];

const saveDiningLayout = vi.fn(
  async (..._args: unknown[]) => undefined
) as unknown as {
  (...args: unknown[]): Promise<undefined>;
  mock: { calls: unknown[][] };
};

vi.mock("~/db/dining", () => ({
  listDiningZones: async () => savedZones,
  listDiningTables: async () => savedTables,
  getTableBoardState: async () => new Map(),
  saveDiningLayout: (...args: unknown[]) =>
    saveDiningLayout(...(args as [unknown, unknown])),
}));

vi.mock("@solidjs/router", () => ({
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: "/tables" }),
  A: (props: { children: string; href: string }) => (
    <a href={props.href}>{props.children}</a>
  ),
}));

// ── matchMedia + ResizeObserver mocks ────────────────────────────
// jsdom lacks both; corvu Dialog/Drawer (AdaptiveDialog) needs them.
let mockMatches: Record<string, boolean> = {};

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", MockResizeObserver);

const MIN_WIDTH_RE = /\(min-width:\s*([\d.]+)px\)/;

const mockMatchMedia = (query: string): MediaQueryList => {
  const match = query.match(MIN_WIDTH_RE);
  const threshold = match
    ? Number.parseFloat(match[1])
    : Number.POSITIVE_INFINITY;
  const matches = mockMatches[`${threshold}`] ?? false;
  return {
    matches,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  } as unknown as MediaQueryList;
};

beforeEach(() => {
  vi.stubGlobal("matchMedia", mockMatchMedia);
  mockMatches = { "600": true, "768": true, "900": true, "1200": true };
});

const { DiningEditorPage, snapToGrid, GRID_STEP_PERCENT } = await import(
  "../index"
);

describe("snapToGrid", () => {
  it("snaps to the nearest 2.5% grid step", () => {
    expect(snapToGrid(11.3)).toBeCloseTo(12.5);
    expect(snapToGrid(13.7)).toBeCloseTo(12.5);
    expect(snapToGrid(48.8)).toBeCloseTo(50);
    expect(snapToGrid(0)).toBe(0);
  });

  it("keeps already-aligned values in place", () => {
    expect(snapToGrid(25)).toBe(25);
    expect(snapToGrid(GRID_STEP_PERCENT * 7)).toBeCloseTo(17.5);
  });
});

describe("DiningEditorPage", () => {
  beforeEach(() => {
    saveDiningLayout.mock.calls.length = 0;
  });
  afterEach(() => {
    vi.clearAllMocks();
  });

  test("renders the active zone's tables with the switcher in the header", async () => {
    const screen = render(() => <DiningEditorPage />);
    await waitFor(() => expect(screen.getByText("M1")).toBeTruthy());
    expect(screen.getByTestId("zone-switcher")).toBeTruthy();
    expect(screen.getAllByText("Indoor").length).toBeGreaterThan(0);
  });

  test("empty state forces the first-run create dialog, auto-closes", async () => {
    vi.doMock("~/db/dining", () => ({
      listDiningZones: async () => [],
      listDiningTables: async () => [],
      getTableBoardState: async () => new Map(),
      saveDiningLayout,
    }));
    vi.resetModules();
    const { DiningEditorPage: Fresh } = await import("../index");
    const screen = render(() => <Fresh />);
    // corvu portal renders to document.body — query raw
    await waitFor(() =>
      expect(
        document.body.querySelector('[data-testid="first-zone-name"]')
      ).toBeTruthy()
    );
    fireEvent.input(
      document.body.querySelector('[data-testid="first-zone-name"]')!,
      { target: { value: "Indoor" } }
    );
    fireEvent.click(
      document.body.querySelector('[data-testid="first-zone-create"]')!
    );
    await waitFor(() =>
      expect(screen.getAllByText("Indoor").length).toBeGreaterThan(0)
    );
    // the dialog auto-closes once the zone exists
    expect(
      document.body.querySelector('[data-testid="first-zone-name"]')
    ).toBeNull();
    // the staged zone SURVIVES the load-hydrate effect (regression: the
    // hydrate used to track zones[0] and wipe the staged zone right
    // after create, re-opening the dialog)
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(screen.baseElement.textContent).toContain("Indoor");
    expect(
      document.body.querySelector('[data-testid="first-zone-name"]')
    ).toBeNull();
  });

  test("add zone via the picker dialog, save commits it", async () => {
    const screen = render(() => <DiningEditorPage />);
    await waitFor(() => expect(screen.getByText("M1")).toBeTruthy());

    // zone creation lives in the picker dialog now
    fireEvent.click(screen.getByTestId("zone-switcher"));
    await waitFor(() =>
      expect(screen.baseElement.textContent).toContain("＋ Zona baru")
    );
    // portal content lives on document.body — assert via text and click
    // through the testing-library query on the body container.
    const createRow = document.body.querySelector(
      '[data-testid="zone-create-row"]'
    );
    expect(createRow).toBeTruthy();
    fireEvent.click(createRow as HTMLElement);
    // dialog content lives in a corvu portal on document.body — query raw
    const nameInput = document.body.querySelector(
      '[placeholder="Misal: Indoor"]'
    );
    expect(nameInput).toBeTruthy();
    fireEvent.input(nameInput as HTMLElement, {
      target: { value: "Teras" },
    });
    const confirm = document.body.querySelector(
      '[data-testid="zone-create-confirm"]'
    );
    expect(confirm).toBeTruthy();
    fireEvent.click(confirm as HTMLElement);

    await waitFor(() =>
      expect(screen.getAllByText("Teras").length).toBeGreaterThan(0)
    );

    fireEvent.click(screen.getByTestId("save-layout"));
    await waitFor(() => expect(saveDiningLayout.mock.calls.length).toBe(1));
    const [zonesArg] = saveDiningLayout.mock.calls[0] as unknown as [
      { name: string }[],
      unknown,
    ];
    expect(zonesArg.map((z) => z.name)).toEqual(["Indoor", "Teras"]);
  });

  test("add table lands in the active zone and saves", async () => {
    const screen = render(() => <DiningEditorPage />);
    await waitFor(() => expect(screen.getByText("M1")).toBeTruthy());

    fireEvent.click(screen.getByTestId("add-table"));
    expect(screen.getByText("M2")).toBeTruthy();

    fireEvent.click(screen.getByTestId("save-layout"));
    await waitFor(() => expect(saveDiningLayout.mock.calls.length).toBe(1));
    const [, tablesArg] = saveDiningLayout.mock.calls[0] as unknown as [
      unknown,
      { label: string; zoneKey: string | null }[],
    ];
    expect(tablesArg.find((t) => t.label === "M2")?.zoneKey).toBe("z-1");
  });

  test("pinch on the canvas zooms the virtual surface", async () => {
    const screen = render(() => <DiningEditorPage />);
    await waitFor(() => expect(screen.getByText("M1")).toBeTruthy());

    const canvas = screen.getByText("M1").closest(".min-w-full") as HTMLElement;
    // two fingers land 60px apart
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerDown(canvas, { pointerId: 2, clientX: 160, clientY: 100 });
    // spread to 120px apart → 2x
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 40, clientY: 100 });
    fireEvent.pointerMove(canvas, { pointerId: 2, clientX: 160, clientY: 100 });

    expect(canvas.style.width).toBe("3200px");
    expect(canvas.style.height).toBe("3200px");

    // fingers lift → scale stays
    fireEvent.pointerUp(canvas, { pointerId: 1 });
    fireEvent.pointerUp(canvas, { pointerId: 2 });
    expect(canvas.style.width).toBe("3200px");
  });

  test("delete table removes it from the staged layout", async () => {
    const screen = render(() => <DiningEditorPage />);
    await waitFor(() => expect(screen.getByText("M1")).toBeTruthy());

    // select the table then delete it from the panel
    fireEvent.click(screen.getByText("M1"));
    fireEvent.click(screen.getByTestId("delete-table"));
    expect(screen.queryByText("M1")).toBeNull();

    fireEvent.click(screen.getByTestId("save-layout"));
    await waitFor(() => expect(saveDiningLayout.mock.calls.length).toBe(1));
    const [, tablesArg] = saveDiningLayout.mock.calls[0] as unknown as [
      unknown,
      { label: string }[],
    ];
    expect(tablesArg.find((t) => t.label === "M1")).toBeUndefined();
  });
});
