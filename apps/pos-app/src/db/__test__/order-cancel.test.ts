import { afterEach, describe, expect, test, vi } from "vitest";

const writeTransaction = vi.fn();
const enqueueChange = vi.fn();

vi.mock("~/lib/api/sync", () => ({
  getSyncClient: () => ({
    enqueueChange,
    writeTransaction,
  }),
}));

vi.mock("~/lib/auth/session", () => ({
  currentMerchantId: () => "merchant-1",
  currentOutletId: () => "outlet-1",
  currentOutletTimezone: () => "Asia/Jakarta",
  currentRegisterId: () => "register-1",
  requireStaffId: () => "staff-1",
}));

vi.mock("~/lib/utils", () => ({
  createLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

const updateChain = {
  returning: vi.fn(),
  set: vi.fn(),
  where: vi.fn(),
};

vi.mock("./index", () => ({
  TABLE: { orders: { id: "id", status: "status" } },
  db: {},
}));

// Build a fake drizzle update builder: update(table).set(...).where(...) -> rows
function mockUpdateSetWhere(resolvedRows: unknown[]) {
  updateChain.set.mockReturnValue(updateChain);
  updateChain.where.mockReturnValue(updateChain);
  updateChain.returning.mockResolvedValue(resolvedRows);
}

const tx = {
  update: () => updateChain,
};

const { cancelOrder } = await import("../orders");

describe("cancelOrder", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  test("marks the order cancelled with attribution and enqueues sync", async () => {
    mockUpdateSetWhere([{ id: "order-1" }]);
    writeTransaction.mockImplementation(
      async (_db: unknown, fn: (tx: unknown) => Promise<unknown>) =>
        await fn(tx)
    );

    await cancelOrder({
      approvedByStaffId: "approver-1",
      cancelledByStaffId: "kasir-1",
      orderId: "order-1",
    });

    const setArg = updateChain.set.mock.calls[0]?.[0] as Record<
      string,
      unknown
    >;
    expect(setArg.status).toBe("cancelled");
    expect(setArg.cancelledByStaffId).toBe("kasir-1");
    expect(setArg.approvedByStaffId).toBe("approver-1");
    expect(setArg.isSynced).toBe(false);

    expect(enqueueChange).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ operation: "update", rowId: "order-1" })
    );
  });

  test("refuses to cancel an order that is not completed", async () => {
    mockUpdateSetWhere([]);
    writeTransaction.mockImplementation(
      async (_db: unknown, fn: (tx: unknown) => Promise<unknown>) =>
        await fn(tx)
    );

    await expect(
      cancelOrder({
        approvedByStaffId: null,
        cancelledByStaffId: "kasir-1",
        orderId: "order-2",
      })
    ).rejects.toThrow("not found or already cancelled");

    expect(enqueueChange).not.toHaveBeenCalled();
  });

  test("records self-attribution for direct manager/owner cancels", async () => {
    mockUpdateSetWhere([{ id: "order-3" }]);
    writeTransaction.mockImplementation(
      async (_db: unknown, fn: (tx: unknown) => Promise<unknown>) =>
        await fn(tx)
    );

    await cancelOrder({
      approvedByStaffId: null,
      cancelledByStaffId: "owner-1",
      orderId: "order-3",
    });

    const setArg = updateChain.set.mock.calls[0]?.[0] as Record<
      string,
      unknown
    >;
    expect(setArg.cancelledByStaffId).toBe("owner-1");
    expect(setArg.approvedByStaffId).toBeNull();
  });
});
