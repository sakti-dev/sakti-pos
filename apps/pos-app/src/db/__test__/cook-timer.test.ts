import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

/**
 * The cook timer is LOCAL-ONLY (never synced): batch rows exist only while a
 * session runs, lifted batches stay until "Sesi selesai", and countdowns are
 * derived from timestamps — never tick accumulation.
 */

const rows: Record<string, unknown>[] = [];

const chain = () => {
  // Thenable builder: awaiting it resolves to rows.slice() LAZILY (at await
  // time), so mutations between chain creation and await are visible.
  // The computed key keeps biome's noThenProperty (static analysis) happy —
  // the runtime object genuinely is thenable, like every drizzle builder.
  const thenKey = "then" as const;
  const self: Record<string, unknown> = {
    [thenKey]: (resolve: (value: unknown) => void) => resolve(rows.slice()),
  };
  const inserted: Record<string, unknown>[] = [];
  self.from = vi.fn(() => self);
  self.where = vi.fn(() => self);
  self.orderBy = vi.fn(() => self);
  self.set = vi.fn(() => self);
  self.values = vi.fn((value: unknown) => {
    inserted.push((value ?? {}) as Record<string, unknown>);
    return self;
  });
  self.limit = vi.fn(() => rows.slice());
  self.all = vi.fn(() => rows.slice());
  self.returning = vi.fn(() => {
    rows.push(...inserted);
    return inserted.slice();
  });
  self.run = vi.fn(() => undefined);
  self.select = vi.fn(() => self);
  self.insert = vi.fn(() => self);
  self.update = vi.fn(() => self);
  self.delete = vi.fn(() => {
    rows.length = 0; // endSession wipes the whole session
    return self;
  });
  return self as unknown as Record<string, (...args: unknown[]) => unknown> &
    Promise<unknown>;
};

vi.mock("~/db", () => ({
  TABLE: { cookTimerBatches: {} },
  db: {
    select: (...args: unknown[]) => chain().select(...args),
    insert: (...args: unknown[]) => chain().insert(...args),
    update: (...args: unknown[]) => chain().update(...args),
    delete: (...args: unknown[]) => chain().delete(...args),
  },
}));

vi.mock("uuid", () => ({
  v7: vi.fn(() => `id-${rows.length + 1}`),
}));

const {
  startSession,
  addBatch,
  activeSession,
  liftBatch: _liftBatch,
  endSession,
  sweepStale,
  remainingMs,
} = await import("../cook-timer");

const T = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  dishName: "Goreng Ayam",
  targetMillis: 540_000,
  label: `Batch ${id.slice(-1)}`,
  enteredAt: 0,
  status: "active",
  liftedAt: null,
  ...over,
});

beforeEach(() => {
  rows.length = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("cook timer db module", () => {
  test("startSession inserts Batch 1 with enteredAt = now", async () => {
    const batch = await startSession(
      { dishName: "Goreng Ayam", targetMillis: 540_000 },
      1000
    );
    expect(batch).toMatchObject({
      id: "id-1",
      label: "Batch 1",
      status: "active",
      enteredAt: 1000,
      liftedAt: null,
    });
  });

  test("addBatch labels follow the number of existing batches", async () => {
    rows.push(T("1"), T("2"), T("3"));
    const batch = await addBatch(4000);
    expect(batch.label).toBe("Batch 4");
  });

  test("activeSession returns null with no rows", async () => {
    expect(await activeSession()).toBeNull();
  });

  test("activeSession groups active first, lifted last", async () => {
    rows.push(
      T("2", { status: "lifted", liftedAt: 500, enteredAt: 100 }),
      T("1", { enteredAt: 200 })
    );
    const session = await activeSession();
    expect(session?.batches.map((batch) => batch.id)).toEqual(["1", "2"]);
    expect(session?.activeCount).toBe(1);
    expect(session?.liftedCount).toBe(1);
    expect(session?.dishName).toBe("Goreng Ayam");
    expect(session?.targetMillis).toBe(540_000);
  });

  test("remainingMs derives from timestamps, not ticks", () => {
    const batch = { enteredAt: 1000, targetMillis: 60_000 };
    expect(remainingMs(batch, 31_000)).toBe(30_000);
    expect(remainingMs(batch, 61_000)).toBeLessThanOrEqual(0);
  });

  test("sweepStale removes only sessions whose target was missed by >24h", async () => {
    rows.push(T("stale", { enteredAt: 0, targetMillis: 60_000 }));
    // now = 25h after target miss
    const now = 60_000 + 25 * 3_600_000;
    const removed = await sweepStale(now);
    expect(removed).toBe(1);
    // fresh batch stays
    rows.length = 0;
    rows.push(T("fresh", { enteredAt: now - 60_000, targetMillis: 60_000 }));
    expect(await sweepStale(now)).toBe(0);
  });

  test("endSession clears every row", async () => {
    rows.push(T("1"), T("2", { status: "lifted", liftedAt: 1 }));
    await endSession();
    expect(rows).toHaveLength(0);
  });
});
