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

const { cancelOrder, fulfillOrder } = await import("../orders");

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

  test("allows cancelling preparing and completed orders", async () => {
    mockUpdateSetWhere([{ id: "order-1" }]);
    writeTransaction.mockImplementation(
      async (_db: unknown, fn: (tx: unknown) => Promise<unknown>) =>
        await fn(tx)
    );

    await cancelOrder({
      approvedByStaffId: null,
      cancelledByStaffId: "kasir-1",
      orderId: "order-1",
    });

    // The guard must accept BOTH made-states: preparing (paid, not yet
    // made) and completed. Walk the drizzle SQL tree for the literals —
    // SKIPPING column.table/parent back-references, whose enum definition
    // contains every status literal and would false-positive.
    const whereArg = updateChain.where.mock.calls[0]?.[0];
    const literals: string[] = [];
    const seen = new Set<object>();
    const walk = (node: unknown, key?: string): void => {
      // column/param back-references carry the table + enum definition,
      // which contains EVERY status literal — false positives.
      if (key === "table" || key === "parent" || key === "encoder" || key === "decoder" || key === "enumValues") {
        return;
      }
      if (typeof node === "string") {
        literals.push(node);
        return;
      }
      if (!node || typeof node !== "object") {
        return;
      }
      if (seen.has(node)) {
        return;
      }
      seen.add(node);
      for (const [childKey, value] of Object.entries(node)) {
        walk(value, childKey);
      }
    };
    walk(whereArg);
    expect(literals).toContain("preparing");
    expect(literals).toContain("completed");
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

  test("fulfillOrder transitions a preparing order to completed", async () => {
    mockUpdateSetWhere([{ id: "order-1" }]);
    writeTransaction.mockImplementation(
      async (_db: unknown, fn: (tx: unknown) => Promise<unknown>) =>
        await fn(tx)
    );

    await fulfillOrder({
      fulfilledByStaffId: "kasir-1",
      orderId: "order-1",
    });

    const setArg = updateChain.set.mock.calls[0]?.[0] as Record<
      string,
      unknown
    >;
    expect(setArg.status).toBe("completed");
    expect(setArg.approvedByStaffId).toBe("kasir-1");
    expect(setArg.isSynced).toBe(false);

    expect(enqueueChange).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ operation: "update", rowId: "order-1" })
    );
  });

  test("fulfillOrder refuses unknown or already-completed orders", async () => {
    mockUpdateSetWhere([]);
    writeTransaction.mockImplementation(
      async (_db: unknown, fn: (tx: unknown) => Promise<unknown>) =>
        await fn(tx)
    );

    await expect(
      fulfillOrder({ fulfilledByStaffId: "kasir-1", orderId: "order-9" })
    ).rejects.toThrow("not found or already fulfilled");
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
