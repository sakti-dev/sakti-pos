import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentCloudStaff: vi.fn(),
  createStaff: vi.fn(),
}));

vi.mock("~/lib/auth/cloud", () => ({
  getCurrentCloudStaff: mocks.getCurrentCloudStaff,
  createStaff: mocks.createStaff,
}));

import { ensureOwnerStaff } from "../owner-staff";

beforeEach(() => {
  mocks.getCurrentCloudStaff.mockReset();
  mocks.createStaff.mockReset();
});

describe("ensureOwnerStaff", () => {
  it("creates the owner staff row when none exists", async () => {
    mocks.getCurrentCloudStaff
      .mockResolvedValueOnce({ staff: null })
      .mockResolvedValueOnce({ staff: { id: "staff-1" } });
    mocks.createStaff.mockResolvedValue({});

    const result = await ensureOwnerStaff({
      merchantId: "m1",
      outletId: "outlet-1",
      ownerName: "Owner",
      pin: "123456",
    });

    expect(result).toEqual({ created: true, staffId: "staff-1" });
    expect(mocks.createStaff).toHaveBeenCalledTimes(1);
    expect(mocks.createStaff).toHaveBeenCalledWith({
      merchantId: "m1",
      outletId: "outlet-1",
      name: "Owner",
      pin: "123456",
      role: "owner",
    });
  });

  it("skips creation when the owner staff row already exists (retry)", async () => {
    // Onboarding retries after a failed sync re-ran staff/create and built
    // up duplicate owner rows server-side — the pre-check is the fix.
    mocks.getCurrentCloudStaff.mockResolvedValue({ staff: { id: "staff-1" } });

    const result = await ensureOwnerStaff({
      merchantId: "m1",
      outletId: "outlet-1",
      ownerName: "Owner",
      pin: "123456",
    });

    expect(result).toEqual({ created: false, staffId: "staff-1" });
    expect(mocks.createStaff).not.toHaveBeenCalled();
  });

  it("throws when creation does not link the cloud account", async () => {
    mocks.getCurrentCloudStaff.mockResolvedValue({ staff: null });
    mocks.createStaff.mockResolvedValue({});

    await expect(
      ensureOwnerStaff({
        merchantId: "m1",
        ownerName: "Owner",
        pin: "123456",
      })
    ).rejects.toThrow("Gagal menghubungkan akun cloud dengan staff");
    expect(mocks.createStaff).toHaveBeenCalledTimes(1);
  });
});
