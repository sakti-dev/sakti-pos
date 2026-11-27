import { describe, expect, test, vi } from "vitest";

vi.mock("../../db", () => ({ db: {}, resetDb: () => undefined }));
vi.mock("cloudflare:workers", () => ({ env: {} }));

const { repository } = await import("../service");

const NOW = Date.now();
const NOW_ISO = new Date(NOW).toISOString();

/** A paid-order push payload in the shape devices sent before drafts. */
function paidPayload() {
  return {
    id: "01j-1",
    outletId: "out-1",
    registerId: null,
    staffId: null,
    orderNumber: "2026-11-27-001",
    totalMinorUnits: 5_000_000,
    paymentMethod: "cash",
    customerName: null,
    amountPaidMinorUnits: 5_000_000,
    changeAmountMinorUnits: 0,
    taxMinorUnits: 0,
    serviceChargeMinorUnits: 0,
    taxPercentage: 0,
    serviceChargePercentage: 0,
    status: "preparing",
    walletId: null,
    cancelledByStaffId: null,
    approvedByStaffId: null,
    deletedAt: null,
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO,
  };
}

describe("orders push payload validation", () => {
  test("paid orders keep validating (regression guard)", () => {
    const row = repository.tables.orders.buildRow({
      row: paidPayload(),
      scopeId: "scope-1",
      syncUpdatedAt: NOW,
      updatedAt: NOW_ISO,
    });
    expect(row.paymentMethod).toBe("cash");
    expect(row.status).toBe("preparing");
  });

  test("accepts an unpaid draft: null paymentMethod + customerName", () => {
    const row = repository.tables.orders.buildRow({
      row: {
        ...paidPayload(),
        paymentMethod: null,
        customerName: "Budi",
        amountPaidMinorUnits: null,
        changeAmountMinorUnits: null,
        status: "draft",
      },
      scopeId: "scope-1",
      syncUpdatedAt: NOW,
      updatedAt: NOW_ISO,
    });
    expect(row.paymentMethod).toBeNull();
    expect(row.customerName).toBe("Budi");
    expect(row.status).toBe("draft");
  });

  test("rejects an unknown status", () => {
    expect(() =>
      repository.tables.orders.buildRow({
        row: { ...paidPayload(), status: "bogus" },
        scopeId: "scope-1",
        syncUpdatedAt: NOW,
        updatedAt: NOW_ISO,
      })
    ).toThrow(/status/);
  });

  test("rejects a non-enum paymentMethod on a paid order", () => {
    expect(() =>
      repository.tables.orders.buildRow({
        row: { ...paidPayload(), paymentMethod: "baroque" },
        scopeId: "scope-1",
        syncUpdatedAt: NOW,
        updatedAt: NOW_ISO,
      })
    ).toThrow(/paymentMethod/);
  });
});
