import { render, screen, waitFor } from "@solidjs/testing-library";
import { beforeEach, describe, expect, it, vi } from "vitest";

const MEMUAT_TEXT = /Memuat data/i;

vi.mock("@solidjs/router", () => ({
  useNavigate: () => () => {},
  A: (props: { children?: import("solid-js").JSX.Element }) => (
    <span>{props.children}</span>
  ),
}));

const mockGetActiveStaff = vi.fn();
const mockGetLastUserId = vi.fn();
vi.mock("~/lib/auth/session", () => ({
  getActiveStaff: (...args: unknown[]) => mockGetActiveStaff(...args),
  getLastUserId: () => mockGetLastUserId(),
}));

const mockGetJoinedStaff = vi.fn();
vi.mock("~/lib/auth/device", () => ({
  getJoinedStaff: () => mockGetJoinedStaff(),
}));

const mockProvisionDeviceScope = vi.fn();
vi.mock("~/lib/auth/startup", () => ({
  provisionDeviceScope: (...args: unknown[]) =>
    mockProvisionDeviceScope(...args),
}));

vi.mock("~/db/staff", () => ({
  verifySupervisorPin: vi.fn().mockResolvedValue(null),
}));

vi.mock("solid-sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

import { PinRightPanel } from "../components/right-panel";

const SYNCED_STAFF = [
  {
    hasPin: true,
    id: "s-9",
    name: "Ayi Nur",
    role: "cashier",
  },
];

describe("pin gate with an unprovisioned fresh join", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    mockProvisionDeviceScope.mockReset();
    mockProvisionDeviceScope.mockResolvedValue(undefined);
    mockGetJoinedStaff.mockReset();
    mockGetActiveStaff.mockReset();
    mockGetLastUserId.mockReturnValue(null);
  });

  it("provisions once and re-reads the roster when the staff row is missing", async () => {
    // Fresh join: nothing synced yet, but the join context is persisted.
    mockGetActiveStaff.mockResolvedValueOnce([]).mockResolvedValueOnce([
      {
        hasPin: true,
        id: "s-9",
        name: "Ayi Nur",
        role: "cashier",
      },
    ]);
    mockGetJoinedStaff.mockReturnValue({
      staffId: "s-9",
      staffName: "Ayi Nur",
      staffRole: "cashier",
      merchantId: "m-1",
      merchantName: "Kopi Senja",
      needsPin: false,
    });

    render(() => <PinRightPanel />);

    await waitFor(() => {
      expect(mockProvisionDeviceScope).toHaveBeenCalledTimes(1);
    });
    // The gate recovers on its own: the synced row appears without the
    // karyawan ever seeing a dead-end screen.
    await waitFor(() => {
      expect(screen.getByText("Ayi Nur")).toBeTruthy();
    });
  });

  it("does not provision when the roster already has the staff", async () => {
    mockGetActiveStaff.mockResolvedValue(SYNCED_STAFF);
    mockGetJoinedStaff.mockReturnValue(null);

    render(() => <PinRightPanel />);

    await waitFor(() => {
      expect(screen.getByText("Ayi Nur")).toBeTruthy();
    });
    expect(mockProvisionDeviceScope).not.toHaveBeenCalled();
  });

  it("does not provision for devices without a join context", async () => {
    mockGetActiveStaff.mockResolvedValue([]);
    mockGetJoinedStaff.mockReturnValue(null);

    render(() => <PinRightPanel />);

    await waitFor(() => {
      expect(screen.getByText(MEMUAT_TEXT)).toBeTruthy();
    });
    expect(mockProvisionDeviceScope).not.toHaveBeenCalled();
  });

  it("keeps the loading state when provisioning fails (no dead numpad)", async () => {
    mockGetActiveStaff.mockResolvedValue([]);
    mockGetJoinedStaff.mockReturnValue({
      staffId: "s-9",
      staffName: "Ayi Nur",
      staffRole: "cashier",
      merchantId: "m-1",
      merchantName: "Kopi Senja",
      needsPin: false,
    });
    mockProvisionDeviceScope.mockRejectedValue(
      new Error("Gagal menyiapkan data toko")
    );

    render(() => <PinRightPanel />);

    await waitFor(() => {
      expect(mockProvisionDeviceScope).toHaveBeenCalledTimes(1);
    });
    // No account card → no numpad → input can never reach a null account.
    expect(screen.getByText(MEMUAT_TEXT)).toBeTruthy();
    expect(screen.queryByText("Ayi Nur")).toBeNull();
  });
});

describe("pin gate account selection after a join", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    mockProvisionDeviceScope.mockReset();
    mockProvisionDeviceScope.mockResolvedValue(undefined);
    mockGetJoinedStaff.mockReset();
    mockGetActiveStaff.mockReset();
    mockGetLastUserId.mockReturnValue(null);
  });

  it("preselects the just-joined staff, not the roster's first row", async () => {
    // Roster ordered by name: the owner sorts first — but THIS device just
    // joined as Ayi (s-9) via her invite code, so the gate opens on her.
    mockGetActiveStaff.mockResolvedValue([
      { hasPin: true, id: "s-1", name: "Budi Owner", role: "owner" },
      { hasPin: true, id: "s-9", name: "Ayi Nur", role: "cashier" },
    ]);
    mockGetJoinedStaff.mockReturnValue({
      staffId: "s-9",
      staffName: "Ayi Nur",
      staffRole: "cashier",
      merchantId: "m-1",
      merchantName: "Kopi Senja",
      needsPin: false,
    });

    render(() => <PinRightPanel />);

    // The joined cashier's card is shown; the owner's card is not.
    await waitFor(() => {
      expect(screen.getByText("Ayi Nur")).toBeTruthy();
    });
    expect(screen.queryByText("Budi Owner")).toBeNull();
  });

  it("falls back to the first roster row on a non-join device", async () => {
    mockGetActiveStaff.mockResolvedValue([
      { hasPin: true, id: "s-1", name: "Budi Owner", role: "owner" },
      { hasPin: true, id: "s-9", name: "Ayi Nur", role: "cashier" },
    ]);
    mockGetJoinedStaff.mockReturnValue(null);

    render(() => <PinRightPanel />);

    await waitFor(() => {
      expect(screen.getByText("Budi Owner")).toBeTruthy();
    });
  });

  it("reopens on the last account that logged in on this device", async () => {
    // Shared tablet: Ayi operated last before the app was closed — the gate
    // reopens on her, even though the owner sorts first in the roster.
    mockGetActiveStaff.mockResolvedValue([
      { hasPin: true, id: "s-1", name: "Budi Owner", role: "owner" },
      { hasPin: true, id: "s-9", name: "Ayi Nur", role: "cashier" },
    ]);
    mockGetJoinedStaff.mockReturnValue(null);
    mockGetLastUserId.mockReturnValue("s-9");

    render(() => <PinRightPanel />);

    await waitFor(() => {
      expect(screen.getByText("Ayi Nur")).toBeTruthy();
    });
    expect(screen.queryByText("Budi Owner")).toBeNull();
  });

  it("falls back to the roster's first row when the last user is gone", async () => {
    // Ayi was deactivated since her last shift — the stale id no longer
    // resolves, so the gate falls back instead of dead-ending.
    mockGetActiveStaff.mockResolvedValue([
      { hasPin: true, id: "s-1", name: "Budi Owner", role: "owner" },
    ]);
    mockGetJoinedStaff.mockReturnValue(null);
    mockGetLastUserId.mockReturnValue("s-9");

    render(() => <PinRightPanel />);

    await waitFor(() => {
      expect(screen.getByText("Budi Owner")).toBeTruthy();
    });
  });
});
