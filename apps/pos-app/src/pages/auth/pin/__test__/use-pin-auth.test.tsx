import { renderHook, waitFor } from "@solidjs/testing-library";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@solidjs/router", () => ({
  useNavigate: () => () => {},
}));

const mockVerifySupervisorPin = vi.fn();
vi.mock("~/db/staff", () => ({
  verifySupervisorPin: (...args: unknown[]) => mockVerifySupervisorPin(...args),
}));

const mockLogin = vi.fn();
const mockSetStaffPinLocal = vi.fn();
vi.mock("~/lib/auth/session", () => ({
  login: (...args: unknown[]) => mockLogin(...args),
  setStaffPinLocal: (...args: unknown[]) => mockSetStaffPinLocal(...args),
}));

vi.mock("solid-sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

import { usePinAuth } from "../use-pin-auth";

const PINLESS_USER = {
  hasPin: false,
  id: "s-9",
  initials: "B",
  name: "Budi",
  role: "Kasir",
  venue: "",
};

function typeSixDigits(auth: ReturnType<typeof usePinAuth>) {
  for (const digit of ["1", "2", "3", "4", "5", "6"]) {
    auth.addDigit(digit);
  }
}

// The 6th digit schedules an auto-submit via setTimeout(submit, 200). With
// real timers, a pending timer must not fire inside a LATER test and hit
// its mocks — so every typing test joins its own timer before asserting,
// and this drain catches any that still leak (handoff gotcha:
// clearAllMocks resets neither implementations nor timers).
afterEach(async () => {
  await new Promise((resolve) => setTimeout(resolve, 250));
});

// Null-account guard tests run FIRST: their hooks are side-effect-free by
// construction (every submit path returns early), so nothing bleeds
// forward. The reverse is NOT safe — an activation test's pending
// auto-submit timer would otherwise land inside these assertions.
describe("pin auth with no account (fresh join before first sync)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("submit is a guarded no-op instead of a null dereference", async () => {
    const { result } = renderHook(() =>
      usePinAuth({ onSuccess: vi.fn(), user: () => null })
    );

    typeSixDigits(result);
    expect(result.pin()).toHaveLength(6);
    // Join the auto-submit timer, then observe: no login path may fire
    // without an account, and nothing may throw.
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(mockLogin).not.toHaveBeenCalled();
    expect(mockSetStaffPinLocal).not.toHaveBeenCalled();
    expect(mockVerifySupervisorPin).not.toHaveBeenCalled();
  });

  it("authorization is rejected without an account", async () => {
    const { result } = renderHook(() =>
      usePinAuth({ onSuccess: vi.fn(), user: () => null })
    );

    result.startAuthorization();
    typeSixDigits(result);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(mockVerifySupervisorPin).not.toHaveBeenCalled();
  });
});

describe("pin auth activation flow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifySupervisorPin.mockReset();
    mockLogin.mockReset();
    mockSetStaffPinLocal.mockReset();
    mockLogin.mockResolvedValue({
      id: "s-9",
      name: "Budi",
      role: "cashier",
    });
    mockSetStaffPinLocal.mockResolvedValue(undefined);
  });

  it("activation: owner/supervisor PIN vouches, then the staff member sets their own", async () => {
    mockVerifySupervisorPin.mockResolvedValue({
      id: "s-1",
      pin: "hash",
      role: "owner",
    });

    const onSuccess = vi.fn();
    const { result } = renderHook(() =>
      usePinAuth({ onSuccess, user: () => PINLESS_USER })
    );

    result.startAuthorization();
    expect(result.mode()).toBe("authorize");

    // The authorizer's PIN — auto-submits after the 6th digit.
    typeSixDigits(result);
    await waitFor(() => {
      expect(result.mode()).toBe("new-pin");
    });
    expect(mockVerifySupervisorPin).toHaveBeenCalledWith("123456");

    // The staff member's own new PIN, then confirmation.
    typeSixDigits(result);
    await waitFor(() => {
      expect(result.mode()).toBe("confirm-pin");
    });
    typeSixDigits(result);
    await waitFor(() => {
      expect(mockSetStaffPinLocal).toHaveBeenCalledWith("s-9", "123456");
    });
    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith("s-9", "123456");
      expect(onSuccess).toHaveBeenCalled();
    });
  });

  it("activation: a wrong authorizer PIN stays in authorize mode with an error", async () => {
    mockVerifySupervisorPin.mockResolvedValue(null);

    const { result } = renderHook(() =>
      usePinAuth({ onSuccess: vi.fn(), user: () => PINLESS_USER })
    );

    result.startAuthorization();
    typeSixDigits(result);

    await waitFor(() => {
      expect(result.error()).toContain("salah");
    });
    expect(result.mode()).toBe("authorize");
    expect(mockSetStaffPinLocal).not.toHaveBeenCalled();
  });

  it("lupa PIN: reuses the same authorize gate for a staff member with a PIN", async () => {
    mockVerifySupervisorPin.mockResolvedValue({
      id: "s-2",
      pin: "hash",
      role: "manager",
    });

    const { result } = renderHook(() =>
      usePinAuth({ onSuccess: vi.fn(), user: () => PINLESS_USER })
    );

    result.startAuthorization();
    typeSixDigits(result);
    await waitFor(() => {
      expect(result.mode()).toBe("new-pin");
    });

    // Supervisor PIN was accepted — manager is an operational authority.
    expect(mockVerifySupervisorPin).toHaveBeenCalledWith("123456");
  });
});
