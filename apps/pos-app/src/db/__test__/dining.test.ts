import { afterEach, describe, expect, test, vi } from "vitest";

/**
 * Dining layout persistence (zones + tables) and the board state derived
 * from live held tabs. Multi-tab per table is the convention: friends sit
 * together and pay apart, so one table may carry several live drafts.
 */

interface ZoneRow {
  createdAt: string;
  deletedAt: string | null;
  height: number;
  id: string;
  isSynced: boolean;
  merchantId: string;
  name: string;
  sortOrder: number;
  updatedAt: string;
  width: number;
  x: number;
  y: number;
}

interface TableRow {
  createdAt: string;
  deletedAt: string | null;
  id: string;
  isSynced: boolean;
  label: string;
  merchantId: string;
  seats: number;
  shape: "circle" | "rect";
  sortOrder: number;
  updatedAt: string;
  x: number;
  y: number;
  zoneId: string | null;
}

interface OrderRow {
  billRequestedAt: string | null;
  customerName: string | null;
  deletedAt: string | null;
  id: string;
  note: string | null;
  orderNumber: string;
  outletId: string;
  status: string;
  tableId: string | null;
  totalMinorUnits: number;
}

const zoneStore: ZoneRow[] = [];
const tableStore: TableRow[] = [];
const orderStore: OrderRow[] = [];
const enqueued: string[] = [];

const resetStores = () => {
  zoneStore.length = 0;
  tableStore.length = 0;
  orderStore.length = 0;
  enqueued.length = 0;
};

const col = (name: string) => ({ name });

// __table markers let the fake tx identify which store a query targets —
// the real TABLE registry has no such marker, tests only.
vi.mock("~/db", () => ({
  TABLE: {
    diningZones: {
      __table: "zones",
      id: col("id"),
      merchantId: col("merchantId"),
      sortOrder: col("sortOrder"),
      deletedAt: col("deletedAt"),
    },
    diningTables: {
      __table: "tables",
      id: col("id"),
      merchantId: col("merchantId"),
      zoneId: col("zoneId"),
      sortOrder: col("sortOrder"),
      deletedAt: col("deletedAt"),
    },
    orders: {
      __table: "orders",
      id: col("id"),
      outletId: col("outletId"),
      status: col("status"),
      tableId: col("tableId"),
      deletedAt: col("deletedAt"),
    },
  },
  db: chain,
}));

vi.mock("drizzle-orm", () => ({
  eq: (column: { name: string }, value: unknown) => ({
    __op: "eq",
    column: column.name,
    value,
  }),
  and: (...parts: unknown[]) => ({ __op: "and", parts }),
  isNull: (column: { name: string }) => ({
    __op: "isNull",
    column: column.name,
  }),
  asc: (column: { name: string }) => ({ __op: "asc", column: column.name }),
}));

const matches = (row: Record<string, unknown>, condition: unknown): boolean => {
  if (condition == null) {
    return true;
  }
  if ((condition as { __op: string }).__op === "and") {
    return (condition as { parts: unknown[] }).parts.every((p) =>
      matches(row, p)
    );
  }
  if ((condition as { __op: string }).__op === "eq") {
    const c = condition as { column: string; value: unknown };
    return row[c.column] === c.value;
  }
  if ((condition as { __op: string }).__op === "isNull") {
    const c = condition as { column: string };
    return row[c.column] === null;
  }
  return true;
};

type AnyRow = Record<string, unknown>;

const storeFor = (kind: string): AnyRow[] => {
  if (kind === "orders") {
    return orderStore as unknown as AnyRow[];
  }
  if (kind === "tables") {
    return tableStore as unknown as AnyRow[];
  }
  return zoneStore as unknown as AnyRow[];
};

/** One drizzle chain shared by `db` and the tx — same store, same ops. */
const makeChain = () => ({
  select: () => ({
    from: (table: { __table: string }) => ({
      where: (condition: unknown) => {
        const run = async (): Promise<AnyRow[]> =>
          storeFor(table.__table).filter((row) => matches(row, condition));
        const promise = run();
        return Object.assign(promise, {
          orderBy: async (...cols: unknown[]): Promise<AnyRow[]> => {
            const rows = await promise;
            return [...rows].sort((a, b) => {
              for (const c of cols) {
                const colName = (c as { column?: string }).column;
                if (!colName || a[colName] === b[colName]) {
                  continue;
                }
                return (a[colName] ?? 0) < (b[colName] ?? 0) ? -1 : 1;
              }
              return String(a.id).localeCompare(String(b.id));
            });
          },
        });
      },
    }),
  }),
  update: (_table: { __table: string }) => ({
    set: (set: Record<string, unknown>) => ({
      where: (condition: unknown) => {
        const c = condition as { column: string; value: unknown };
        for (const row of storeFor((_table as { __table: string }).__table)) {
          if (row[c.column] === c.value) {
            Object.assign(row, set);
          }
        }
      },
    }),
  }),
  insert: (_table: { __table: string }) => ({
    values: (values: Record<string, unknown>) => ({
      returning: () => {
        // Mirror drizzle's client-side defaults ($defaultFn id, nullable
        // deleted_at) or the row won't read back like a live row.
        const row = {
          id: values.id ?? crypto.randomUUID(),
          deletedAt: values.deletedAt ?? null,
          isSynced: values.isSynced ?? false,
          ...values,
        };
        storeFor((_table as { __table: string }).__table).push(row);
        return Promise.resolve([row]);
      },
    }),
  }),
});

const chain = makeChain();
const fakeTx = chain;

vi.mock("~/lib/api/sync", () => ({
  getSyncClient: () => ({
    enqueueChange: vi.fn(async (_tx: unknown, change: { rowId: string }) =>
      enqueued.push(change.rowId)
    ),
    writeTransaction: async (
      _db: unknown,
      fn: (t: unknown) => Promise<unknown>
    ) => {
      await fn(fakeTx);
    },
  }),
}));

vi.mock("~/lib/auth/session", () => ({
  currentMerchantId: () => "merchant-1",
  currentOutletId: () => "outlet-1",
}));

const zone = (over: Partial<ZoneRow> & { id: string }): ZoneRow => ({
  merchantId: "merchant-1",
  name: "Lantai 1",
  sortOrder: 0,
  x: 0,
  y: 0,
  width: 100,
  height: 30,
  deletedAt: null,
  isSynced: true,
  createdAt: "",
  updatedAt: "",
  ...over,
});

const table = (over: Partial<TableRow> & { id: string }): TableRow => ({
  merchantId: "merchant-1",
  zoneId: "z-1",
  label: "M1",
  shape: "circle",
  seats: 4,
  x: 0,
  y: 0,
  sortOrder: 0,
  deletedAt: null,
  isSynced: true,
  createdAt: "",
  updatedAt: "",
  ...over,
});

const draft = (over: Partial<OrderRow> & { id: string }): OrderRow => ({
  outletId: "outlet-1",
  orderNumber: "2026-11-30-001",
  status: "draft",
  tableId: null,
  customerName: null,
  note: null,
  totalMinorUnits: 100_000,
  billRequestedAt: null,
  deletedAt: null,
  ...over,
});

describe("dining reads", () => {
  afterEach(() => {
    resetStores();
    vi.clearAllMocks();
  });

  test("listDiningTables returns live tables in display order", async () => {
    tableStore.push(
      table({ id: "t-2", label: "M2", sortOrder: 1 }),
      table({ id: "t-0", label: "M1", sortOrder: 0 }),
      table({ id: "t-dead", label: "GONE", sortOrder: 2, deletedAt: "x" })
    );

    const { listDiningTables } = await import("../dining");
    const rows = await listDiningTables();
    expect(rows.map((r) => r.id)).toEqual(["t-0", "t-2"]);
  });

  test("listDiningZones returns live zones in display order", async () => {
    zoneStore.push(
      zone({ id: "z-2", name: "Lantai 2", sortOrder: 1 }),
      zone({ id: "z-0", name: "Lantai 1", sortOrder: 0 })
    );

    const { listDiningZones } = await import("../dining");
    const rows = await listDiningZones();
    expect(rows.map((r) => r.name)).toEqual(["Lantai 1", "Lantai 2"]);
  });
});

describe("saveDiningLayout", () => {
  afterEach(() => {
    resetStores();
    vi.clearAllMocks();
  });

  test("soft-deletes removed rows, inserts new ones, updates moved ones", async () => {
    zoneStore.push(zone({ id: "z-old" }), zone({ id: "z-keep" }));
    tableStore.push(
      table({ id: "t-old", label: "M9" }),
      table({ id: "t-move", label: "M2", x: 10, y: 10, sortOrder: 1 })
    );

    const { saveDiningLayout } = await import("../dining");
    await saveDiningLayout(
      // z-old removed, z-new added
      [
        {
          id: "z-keep",
          name: "Lantai 1",
          sortOrder: 0,
          x: 0,
          y: 0,
          width: 100,
          height: 40,
        },
      ],
      [
        // t-old removed; t-move moved; t-new added without an id
        {
          id: "t-move",
          zoneId: "z-keep",
          label: "M2",
          shape: "circle",
          seats: 4,
          x: 40,
          y: 30,
          sortOrder: 1,
        },
        {
          zoneId: "z-keep",
          label: "M3",
          shape: "rect",
          seats: 2,
          x: 70,
          y: 30,
          sortOrder: 2,
        },
      ]
    );

    expect(zoneStore.find((z) => z.id === "z-old")!.deletedAt).not.toBeNull();
    expect(
      zoneStore.some((z) => z.name === "Lantai 1" && z.height === 40)
    ).toBe(true);
    expect(tableStore.find((t) => t.id === "t-old")!.deletedAt).not.toBeNull();
    expect(tableStore.find((t) => t.id === "t-move")!.x).toBe(40);
    const added = tableStore.find((t) => t.label === "M3");
    expect(added).toBeDefined();
    expect(added!.deletedAt).toBeNull();
    // every touched row enqueued for sync
    expect(enqueued).toContain("z-old");
    expect(enqueued).toContain("t-move");
    expect(enqueued.length).toBeGreaterThanOrEqual(4);
  });
});

describe("getTableBoardState", () => {
  afterEach(() => {
    resetStores();
    vi.clearAllMocks();
  });

  test("groups live drafts per table; multi-tab sums; ignores paid and seatless", async () => {
    orderStore.push(
      draft({
        id: "o-1",
        tableId: "t-1",
        customerName: "Ibu Sari",
        totalMinorUnits: 200_000,
      }),
      draft({
        id: "o-2",
        tableId: "t-1",
        note: "Budi",
        totalMinorUnits: 100_000,
      }),
      draft({
        id: "o-3",
        tableId: "t-2",
        totalMinorUnits: 50_000,
        billRequestedAt: "2026-11-30T10:00:00Z",
      }),
      draft({ id: "o-4", tableId: null, customerName: "No seat" }),
      // paid — no longer on the board
      draft({
        id: "o-5",
        tableId: "t-1",
        status: "preparing",
        totalMinorUnits: 900_000,
      }),
      // cancelled elsewhere
      draft({ id: "o-6", tableId: "t-2", deletedAt: "x" })
    );

    const { getTableBoardState } = await import("../dining");
    const board = await getTableBoardState();

    expect(board.get("t-1")).toEqual({
      tabCount: 2,
      totalMinorUnits: 300_000,
      billRequested: false,
      tabs: [
        {
          orderId: "o-1",
          label: "Ibu Sari",
          totalMinorUnits: 200_000,
          billRequested: false,
        },
        {
          orderId: "o-2",
          label: "Budi",
          totalMinorUnits: 100_000,
          billRequested: false,
        },
      ],
    });
    expect(board.get("t-2")).toEqual({
      tabCount: 1,
      totalMinorUnits: 50_000,
      billRequested: true,
      tabs: [
        {
          orderId: "o-3",
          label: "2026-11-30-001",
          totalMinorUnits: 50_000,
          billRequested: true,
        },
      ],
    });
    expect(board.has("t-1") && board.get("t-1")!.tabs[0].label).toBe(
      "Ibu Sari"
    );
  });

  test("setBillRequested stamps and clears the flag", async () => {
    orderStore.push(draft({ id: "o-8", tableId: "t-1", totalMinorUnits: 1 }));

    const { setBillRequested } = await import("../dining");
    await setBillRequested("o-8", true);
    expect(orderStore[0].billRequestedAt).not.toBeNull();
    expect(enqueued).toContain("o-8");

    await setBillRequested("o-8", false);
    expect(orderStore[0].billRequestedAt).toBeNull();
  });

  test("tab label falls back to note, then order number", async () => {
    orderStore.push(
      draft({
        id: "o-7",
        tableId: "t-1",
        note: "nasi porsi besar",
        totalMinorUnits: 1,
      })
    );

    const { getTableBoardState } = await import("../dining");
    const board = await getTableBoardState();
    expect(board.get("t-1")!.tabs[0].label).toBe("nasi porsi besar");
  });
});
