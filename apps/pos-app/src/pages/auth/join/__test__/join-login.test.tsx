import { render, screen, waitFor } from "@solidjs/testing-library";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockNavigate = vi.fn();
const mockLogin = vi.fn();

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
  login: (...args: unknown[]) => mockLogin(...args),
  setScope: vi.fn(),
}));

const mockProvisionDeviceScope = vi.fn();
vi.mock("~/lib/auth/startup", () => ({
  provisionDeviceScope: (...args: unknown[]) =>
    mockProvisionDeviceScope(...args),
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

const GAGAL_TEXT = /gagal/i;

function setNativeValue(el: HTMLInputElement, value: string) {
  el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("join page — cloud-first PIN, sync, local login", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    mockJoinDevice.mockReset();
    mockUpdateOwnDevicePin.mockReset();
    mockLogin.mockReset();
    mockProvisionDeviceScope.mockReset();
    mockProvisionDeviceScope.mockResolvedValue(undefined);
    mockLogin.mockResolvedValue({
      id: "s-1",
      name: "Eka",
      role: "cashier",
    });
    mockNavigate.mockReset();
  });

  it("after setting the PIN: syncs the merchant scope, then logs in locally", async () => {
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

    // 1. PIN went to the cloud first.
    await waitFor(() => {
      expect(mockUpdateOwnDevicePin).toHaveBeenCalledWith("123456");
    });
    // 2. The device pipeline was provisioned (scope + client + baseline
    //    pull) BEFORE any login attempt.
    await waitFor(() => {
      expect(mockProvisionDeviceScope).toHaveBeenCalledTimes(1);
    });
    // 3. Login is LOCAL — the synced row is the credential, no cloud
    //    fallback session vouching for an identity the DB cannot confirm.
    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith("s-1", "123456");
    });
    expect(mockLogin).toHaveBeenCalledTimes(1);
    // Every role lands on the home shell now — the register is a screen
    // they navigate to, not a destination the login forces.
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/", { replace: true });
    });
  });

  it("surfaces a sync failure instead of stranding the karyawan", async () => {
    mockJoinDevice.mockResolvedValue({ ...JOIN_RESULT, hasPin: false });
    mockUpdateOwnDevicePin.mockResolvedValue({ ok: true });
    // Provisioning is what delivers the staff row — if it fails, login
    // would verify against nothing. The error must surface on the form.
    mockProvisionDeviceScope.mockRejectedValue(
      new Error("Gagal menyiapkan data toko — coba lagi")
    );

    render(() => <JoinPage />);

    setNativeValue(screen.getByPlaceholderText("AB12CD34"), "AB12CD34");
    screen.getByText("Hubungkan Perangkat").click();

    await waitFor(() => {
      expect(screen.getByLabelText("PIN baru")).toBeTruthy();
    });
    setNativeValue(screen.getByLabelText("PIN baru"), "123456");
    setNativeValue(screen.getByLabelText("Konfirmasi PIN baru"), "123456");
    screen.getByText("Simpan PIN").click();

    // The provisioning failed — the error must be visible on the form, and
    // navigation must NOT happen.
    await waitFor(() => {
      expect(screen.getByText(GAGAL_TEXT)).toBeTruthy();
    });
    expect(mockNavigate).not.toHaveBeenCalledWith(
      "/transactions/cash-register",
      { replace: true }
    );
  });
});
