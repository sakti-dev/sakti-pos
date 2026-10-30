import { render, screen, waitFor } from "@solidjs/testing-library";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockSwitchOutletContext = vi.fn();
vi.mock("~/lib/auth/startup", () => ({
  switchOutletContext: (...args: unknown[]) => mockSwitchOutletContext(...args),
}));

const mockRole = vi.fn();
const mockOutletId = vi.fn();
vi.mock("~/lib/auth/session", () => ({
  currentUserRole: () => mockRole(),
  currentOutletId: () => mockOutletId(),
}));

const mockInvalidate = vi.fn().mockResolvedValue(undefined);
vi.mock("@tanstack/solid-query", () => ({
  useQueryClient: () => ({ invalidateQueries: mockInvalidate }),
}));

vi.mock("solid-sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

import { OutletSwitcher } from "../outlet-switcher";

const OUTLETS = [
  { id: "o-1", name: "Kemang" },
  { id: "o-2", name: "Bintaro" },
];

describe("outlet switcher", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSwitchOutletContext.mockReset();
    mockSwitchOutletContext.mockResolvedValue(undefined);
    mockRole.mockReturnValue("owner");
    mockOutletId.mockReturnValue("o-1");
  });

  it("is hidden when the merchant has only one outlet", () => {
    render(() => <OutletSwitcher outlets={[OUTLETS[0]]} />);

    expect(screen.queryByText("Ganti Outlet")).toBeNull();
  });

  it("is hidden for a cashier even with multiple outlets", () => {
    mockRole.mockReturnValue("cashier");
    render(() => <OutletSwitcher outlets={OUTLETS} />);

    expect(screen.queryByText("Ganti Outlet")).toBeNull();
  });

  it("lets an owner switch outlet with full context rebind", async () => {
    render(() => <OutletSwitcher outlets={OUTLETS} />);

    screen.getByText("Ganti Outlet").click();

    await waitFor(() => {
      expect(screen.getByText("Bintaro")).toBeTruthy();
    });
    screen.getByText("Bintaro").click();

    await waitFor(() => {
      expect(mockSwitchOutletContext).toHaveBeenCalledWith("o-2");
    });
    await waitFor(() => {
      expect(mockInvalidate).toHaveBeenCalledWith({ queryKey: ["drizzle"] });
    });
  });
});
