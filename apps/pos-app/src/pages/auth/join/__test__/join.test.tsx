import { render, screen, waitFor } from "@solidjs/testing-library";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockNavigate = vi.fn();
const mockLoginWithCloudStaff = vi.fn();

vi.mock("@solidjs/router", () => ({
  useNavigate: () => mockNavigate,
}));

const mockJoinDevice = vi.fn();
const mockUpdateOwnDevicePin = vi.fn();

vi.mock("~/lib/auth/cloud", () => ({
  joinDevice: (...args: unknown[]) => mockJoinDevice(...(args as [string])),
  updateOwnDevicePin: (...args: unknown[]) => mockUpdateOwnDevicePin(...args),
}));

vi.mock("~/lib/auth/session", () => ({
  login: (...args: unknown[]) => mockLoginWithCloudStaff(...args),
  setScope: vi.fn(),
}));

const mockProvisionDeviceScope = vi.fn();
vi.mock("~/lib/auth/startup", () => ({
  provisionDeviceScope: (...args: unknown[]) =>
    mockProvisionDeviceScope(...args),
}));

const mockGetJoinedStaff = vi.fn();

vi.mock("~/lib/auth/device", () => ({
  DeviceStorage: {
    saveToken: vi.fn().mockResolvedValue(undefined),
    getToken: vi.fn().mockResolvedValue(null),
    clearToken: vi.fn().mockResolvedValue(undefined),
  },
  clearJoinedStaff: vi.fn(() => mockGetJoinedStaff.mockReturnValue(null)),
  getJoinedStaff: () => mockGetJoinedStaff(),
  setJoinedStaff: (staff: unknown) => mockGetJoinedStaff.mockReturnValue(staff),
}));

import JoinPage from "../index";

const JOIN_RESULT = {
  deviceToken: "sakti_dev_abc",
  merchantId: "m-1",
  merchantName: "Kopi Senja",
  staffId: "s-1",
  staffName: "Eka",
  staffRole: "cashier",
  outletId: null,
  hasPin: false,
};

const TEMP_PIN_TEXT = /PIN sementara/i;
const SIGN_OUT_TEXT = /Keluar dari perangkat ini/;
const CONNECTED_TEXT = /terhubung dengan akun karyawan/;

function setNativeValue(el: HTMLInputElement, value: string) {
  el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("join page step machine", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    // clearAllMocks keeps implementations — drop the joined-staff leak
    // from a previous test's setJoinedStaff.
    mockGetJoinedStaff.mockReset();
    mockJoinDevice.mockReset();
    mockUpdateOwnDevicePin.mockReset();
    mockLoginWithCloudStaff.mockReset();
    mockProvisionDeviceScope.mockReset();
    mockProvisionDeviceScope.mockResolvedValue(undefined);
    mockLoginWithCloudStaff.mockResolvedValue({
      id: "s-1",
      name: "Eka",
      role: "cashier",
    });
    mockNavigate.mockReset();
  });

  it("asks for a new PIN right after joining a PIN-less staff row", async () => {
    mockJoinDevice.mockResolvedValue({ ...JOIN_RESULT, hasPin: false });

    render(() => <JoinPage />);

    setNativeValue(screen.getByPlaceholderText("AB12CD34"), "AB12CD34");
    screen.getByText("Hubungkan Perangkat").click();

    await waitFor(() => {
      expect(screen.getByLabelText("PIN baru")).toBeTruthy();
    });
    expect(screen.getByLabelText("Konfirmasi PIN baru")).toBeTruthy();
    // Temp PINs are gone: there is nothing to verify against.
    expect(screen.queryByText(TEMP_PIN_TEXT)).toBeNull();
    // The profile card must NOT render yet.
    expect(screen.queryByText(SIGN_OUT_TEXT)).toBeNull();
  });

  it("routes to the PIN gate when the staff row already has a PIN", async () => {
    mockJoinDevice.mockResolvedValue({ ...JOIN_RESULT, hasPin: true });

    render(() => <JoinPage />);

    setNativeValue(screen.getByPlaceholderText("AB12CD34"), "AB12CD34");
    screen.getByText("Hubungkan Perangkat").click();

    // Entering the app always requires knowing the PIN — no session from
    // the join alone. The device pipeline must be provisioned BEFORE the
    // gate renders: the gate's roster and PIN verification both read the
    // local DB, which is empty until the baseline pull lands the row.
    await waitFor(() => {
      expect(mockProvisionDeviceScope).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/auth/pin", { replace: true });
    });
    expect(screen.queryByLabelText("PIN baru")).toBeNull();
  });

  it("logs the karyawan into the kasir right after the PIN is saved", async () => {
    mockJoinDevice.mockResolvedValue({ ...JOIN_RESULT, hasPin: false });
    mockUpdateOwnDevicePin.mockResolvedValue({ ok: true });

    render(() => <JoinPage />);

    setNativeValue(screen.getByPlaceholderText("AB12CD34"), "AB12CD34");
    screen.getByText("Hubungkan Perangkat").click();

    await waitFor(() => {
      expect(screen.getByLabelText("PIN baru")).toBeTruthy();
    });
    setNativeValue(screen.getByLabelText("PIN baru"), "123456");
    setNativeValue(screen.getByLabelText("Konfirmasi PIN baru"), "123456");
    screen.getByText("Simpan PIN").click();

    await waitFor(() => {
      // Local login: (staffId, plainPin) — the synced row is the credential.
      expect(mockLoginWithCloudStaff).toHaveBeenCalledWith("s-1", "123456");
    });
    // One argument: the new PIN. There is no temp PIN to verify anymore.
    expect(mockUpdateOwnDevicePin).toHaveBeenCalledWith("123456");
    expect(mockUpdateOwnDevicePin).toHaveBeenCalledTimes(1);
    // Kasir lands on the home shell like every role.
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/", { replace: true });
    });
  });

  it("a returning joined device boots into its profile", async () => {
    mockGetJoinedStaff.mockReturnValue({
      staffId: "s-1",
      staffName: "Eka",
      staffRole: "cashier",
      merchantId: "m-1",
      merchantName: "Kopi Senja",
    });

    render(() => <JoinPage />);

    await waitFor(() => {
      expect(screen.getByText(CONNECTED_TEXT)).toBeTruthy();
    });
    expect(screen.queryByPlaceholderText("AB12CD34")).toBeNull();
  });

  it("a returning device with a pending PIN setup reopens the PIN step", async () => {
    // Recovery path: the device joined (invite consumed) but the initial
    // PIN call failed — reopening the app must offer the PIN form again,
    // not strand the karyawan on the profile with no way to set a PIN.
    mockGetJoinedStaff.mockReturnValue({
      staffId: "s-1",
      staffName: "Nisa",
      staffRole: "cashier",
      merchantId: "m-1",
      merchantName: "Kopi Senja",
      needsPin: true,
    });

    render(() => <JoinPage />);

    await waitFor(() => {
      expect(screen.getByLabelText("PIN baru")).toBeTruthy();
    });
    expect(screen.queryByPlaceholderText("AB12CD34")).toBeNull();
  });
});
