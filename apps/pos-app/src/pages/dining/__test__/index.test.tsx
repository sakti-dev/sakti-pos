import { fireEvent, render, waitFor } from "@solidjs/testing-library";
import { afterEach, describe, expect, test, vi } from "vitest";

/**
 * The table layout editor: staged zone/table CRUD (add, rename, delete),
 * Simpan commits once through saveDiningLayout, Batal restores the last
 * saved layout. Drag positioning is pointer-math on real devices — the
 * tests pin the data flow, not the gesture math.
 */

const savedZones = [
  {
    id: "z-1",
    merchantId: "m",
    name: "Indoor",
    sortOrder: 0,
    x: 0,
    y: 0,
    width: 100,
    height: 50,
    deletedAt: null,
  },
];
const savedTables = [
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

const { DiningEditorPage } = await import("../index");

describe("DiningEditorPage", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  test("renders the saved layout", async () => {
    const screen = render(() => <DiningEditorPage />);
    await waitFor(() => expect(screen.getByText("M1")).toBeTruthy());
    // select the zone → its name becomes editable
    fireEvent.click(screen.getByText("Indoor"));
    expect(screen.getByDisplayValue("Indoor")).toBeTruthy();
  });

  test("add zone → rename → save commits the staged layout", async () => {
    const screen = render(() => <DiningEditorPage />);
    await waitFor(() => expect(screen.getByText("M1")).toBeTruthy());

    fireEvent.click(screen.getByTestId("add-zone"));
    const nameInput = screen.getByDisplayValue("Zona baru");
    fireEvent.input(nameInput, { target: { value: "Teras" } });

    fireEvent.click(screen.getByTestId("save-layout"));
    await waitFor(() => expect(saveDiningLayout).toHaveBeenCalledTimes(1));
    const [zonesArg, tablesArg] = saveDiningLayout.mock.calls[0] as unknown as [
      { name: string }[],
      { label: string }[],
    ];
    expect(zonesArg.map((z) => z.name)).toContain("Teras");
    expect(tablesArg.map((t) => t.label)).toContain("M1");
  });

  test("add table gets the next auto label inside the selected zone", async () => {
    const screen = render(() => <DiningEditorPage />);
    await waitFor(() => expect(screen.getByText("M1")).toBeTruthy());

    fireEvent.click(screen.getByTestId("add-table"));
    expect(screen.getByText("M2")).toBeTruthy();

    fireEvent.click(screen.getByTestId("save-layout"));
    await waitFor(() => expect(saveDiningLayout).toHaveBeenCalledTimes(1));
    const [, tablesArg] = saveDiningLayout.mock.calls[0] as unknown as [
      unknown,
      { label: string; zoneId: string | null }[],
    ];
    expect(tablesArg.find((t) => t.label === "M2")?.zoneId).toBe("z-1");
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

  test("Batal restores the last saved layout (staged changes dropped)", async () => {
    const screen = render(() => <DiningEditorPage />);
    await waitFor(() => expect(screen.getByText("M1")).toBeTruthy());

    fireEvent.click(screen.getByTestId("add-table"));
    expect(screen.getByText("M2")).toBeTruthy();

    fireEvent.click(screen.getByTestId("cancel-layout"));
    expect(screen.queryByText("M2")).toBeNull();
    expect(saveDiningLayout).not.toHaveBeenCalled();
  });

  test("delete table removes it from the staged layout", async () => {
    const screen = render(() => <DiningEditorPage />);
    await waitFor(() => expect(screen.getByText("M1")).toBeTruthy());

    // select the table then delete it from the panel
    fireEvent.click(screen.getByText("M1"));
    fireEvent.click(screen.getByTestId("delete-table"));
    expect(screen.queryByText("M1")).toBeNull();

    fireEvent.click(screen.getByTestId("save-layout"));
    await waitFor(() => expect(saveDiningLayout).toHaveBeenCalledTimes(1));
    const [, tablesArg] = saveDiningLayout.mock.calls[0] as unknown as [
      unknown,
      { label: string }[],
    ];
    expect(tablesArg.find((t) => t.label === "M1")).toBeUndefined();
  });
});
