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
  newId: () => "test-id",
}));

const updateChain = {
  returning: vi.fn(),
  set: vi.fn(),
  where: vi.fn(),
};

const insertChain = {
  returning: vi.fn(),
  values: vi.fn().mockReturnThis(),
};

vi.mock("./index", () => ({
  TABLE: {
    orders: { id: "id", status: "status" },
    wallets: {
      currentBalanceMinorUnits: "currentBalanceMinorUnits",
      id: "id",
    },
    walletTransactions: {
      amountMinorUnits: "amountMinorUnits",
      id: "id",
      outletId: "outletId",
      referenceId: "referenceId",
      type: "type",
      walletId: "walletId",
    },
  },
  db: {},
}));

// Build a fake drizzle update builder: update(table).set(...).where(...) -> rows
function mockUpdateSetWhere(resolvedRows: unknown[]) {
  updateChain.set.mockReturnValue(updateChain);
  updateChain.where.mockReturnValue(updateChain);
  updateChain.returning.mockResolvedValue(resolvedRows);
}

// select(table).from(table).where(cond) -> rows. Two selects happen in the
// reversal flow: [0] = deposit lookup, [1] = wallet balance read.
let selectResults: unknown[][] = [];
const tx = {
  insert: () => insertChain,
  select: () => {
    const rows = selectResults.shift() ?? [];
    return {
      from: () => ({
        where: () => Promise.resolve(rows),
      }),
    };
  },
  update: () => updateChain,
};

const { cancelOrder, fulfillOrder } = await import("../orders");

describe("cancelOrder", () => {
  afterEach(() => {
    vi.clearAllMocks();
    selectResults = [];
  });

  test("cancels an unpaid draft with no reversal entries", async () => {
    mockUpdateSetWhere([{ id: "draft-1" }]);
    selectResults = []; // drafts have no wallet deposits
    writeTransaction.mockImplementation(
      async (_db: unknown, fn: (tx: unknown) => Promise<unknown>) =>
        await fn(tx)
    );

    await cancelOrder({
      approvedByStaffId: null,
      cancelledByStaffId: "kasir-1",
      orderId: "draft-1",
    });

    const setArg = updateChain.set.mock.calls[0]?.[0] as Record<
      string,
      unknown
    >;
    expect(setArg.status).toBe("cancelled");
    // Nothing was deposited for a draft — no reversal ledger row.
    expect(insertChain.values).not.toHaveBeenCalled();
  });

  test("marks the order cancelled with attribution and enqueues sync", async () => {
    mockUpdateSetWhere([{ id: "order-1" }]);
    selectResults = []; // no wallet deposits — the reversal loop is a no-op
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

  test("cancellation reverses wallet deposits (ledger + balance)", async () => {
    mockUpdateSetWhere([{ id: "order-1" }]);
    // The sale deposited 13.000 into the cash wallet; its current balance
    // has moved on since (19.000). The reversal must subtract the ORIGINAL
    // deposit, not the whole balance.
    selectResults = [
      [
        // select 1 — the sale's deposit rows
        { amountMinorUnits: 1_300_000, outletId: "outlet-1", walletId: "cash" },
      ],
      [
        // select 2 — the cash wallet's CURRENT balance
        { currentBalanceMinorUnits: 1_900_000 },
      ],
    ];
    insertChain.returning.mockResolvedValue([{ id: "ledger-1" }]);
    writeTransaction.mockImplementation(
      async (_db: unknown, fn: (tx: unknown) => Promise<unknown>) =>
        await fn(tx)
    );

    await cancelOrder({
      approvedByStaffId: "approver-1",
      cancelledByStaffId: "kasir-1",
      orderId: "order-1",
    });

    // Reversal ledger row: negative "sale" referencing the same order.
    expect(insertChain.values).toHaveBeenCalledWith(
      expect.objectContaining({
        amountMinorUnits: -1_300_000,
        notes: "Pembatalan pesanan",
        referenceId: "order-1",
        type: "sale",
        walletId: "cash",
      })
    );
    expect(enqueueChange).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ operation: "insert", rowId: "ledger-1" })
    );

    // Wallet balance: deposit subtracted from the CURRENT balance.
    const walletCalls = (
      updateChain.set.mock.calls as [Record<string, unknown>][]
    ).filter(([arg]) => "currentBalanceMinorUnits" in arg);
    expect(walletCalls.at(-1)?.[0].currentBalanceMinorUnits).toBe(600_000);
    expect(enqueueChange).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ operation: "update", rowId: "cash" })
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
      if (
        key === "table" ||
        key === "parent" ||
        key === "encoder" ||
        key === "decoder" ||
        key === "enumValues"
      ) {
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
