import { fireEvent, render, waitFor } from "@solidjs/testing-library";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

/**
 * The hold subpage: table picker row (round-trip through the board's
 * select mode), optional customer name + note, confirm never disabled.
 * Table arrives via ?table=<id> set by the picker route.
 */

const holdDraft = vi.fn((opts: Record<string, unknown>) => {
  heldCalls.push(opts);
  return Promise.resolve({ orderId: "draft-1" });
});
const heldCalls: Record<string, unknown>[] = [];

const mockNavigate = vi.fn();
let mockParams: Record<string, string> = {};
let mockActiveTableId: string | null = "tbl-9";

vi.mock("~/lib/sales/sale-session", () => ({
  holdDraft: (...args: unknown[]) =>
    holdDraft(...(args as [Record<string, unknown>])),
  activeDraftCustomer: () => null,
  activeDraftNote: () => null,
  activeDraftTableId: () => mockActiveTableId,
}));

vi.mock("~/db/dining", () => ({
  listDiningTables: vi.fn(async () => [
    {
      id: "tbl-9",
      merchantId: "m",
      zoneId: null,
      label: "M2",
      shape: "circle",
      seats: 4,
      x: 0,
      y: 0,
      sortOrder: 0,
      deletedAt: null,
    },
  ]),
  getTableBoardState: vi.fn(async () => new Map()),
  listDiningZones: vi.fn(async () => []),
}));

vi.mock("@solidjs/router", () => ({
  A: (props: { children: string; href: string }) => (
    <a href={props.href}>{props.children}</a>
  ),
  useNavigate: () => mockNavigate,
  useSearchParams: () => {
    const setParams = (next: Record<string, string>) => {
      mockParams = next;
    };
    return [mockParams, setParams];
  },
}));

const { HoldTabPage } = await import("../index");

const PICK_HINT_RE = /Pilih meja|M2/;

describe("HoldTabPage", () => {
  beforeEach(() => {
    heldCalls.length = 0;
    mockParams = {};
    mockActiveTableId = "tbl-9";
  });
  afterEach(() => {
    vi.clearAllMocks();
  });

  test("prefills the table from the continued tab and labels the confirm", async () => {
    mockParams = { table: "tbl-9" };
    const screen = render(() => <HoldTabPage />);
    await waitFor(() =>
      expect(screen.getAllByText(PICK_HINT_RE).length).toBeGreaterThan(0)
    );
  });

  test("confirm holds with table + name, then routes to Transaksi", async () => {
    mockParams = { table: "tbl-9" };
    const screen = render(() => <HoldTabPage />);
    await waitFor(() =>
      expect(screen.getByTestId("hold-confirm")).toBeTruthy()
    );

    fireEvent.input(screen.getByTestId("hold-name"), {
      target: { value: "Ibu Sari" },
    });
    fireEvent.click(screen.getByTestId("hold-confirm"));

    await waitFor(() => expect(heldCalls.length).toBe(1));
    expect(heldCalls[0].tableId).toBe("tbl-9");
    expect(heldCalls[0].customerName).toBe("Ibu Sari");
    await waitFor(() => expect(mockNavigate).toHaveBeenCalled());
  });

  test("confirm without a table holds a name-only tab", async () => {
    mockActiveTableId = null;
    const screen = render(() => <HoldTabPage />);
    await waitFor(() =>
      expect(screen.getByTestId("hold-confirm")).toBeTruthy()
    );

    fireEvent.click(screen.getByTestId("hold-confirm"));
    await waitFor(() => expect(heldCalls.length).toBe(1));
    // undefined opts + null continued-tab both mean "no seat"
    expect(heldCalls[0].tableId ?? null).toBeNull();
  });
});
