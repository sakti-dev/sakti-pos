import { describe, expect, it } from "vitest";

import { claimVoucher, releaseClaim } from "../src/claim";
import type { Db } from "../src/db/client";
import { claims } from "../src/db/schema";

/**
 * Minimal drizzle-shaped fake: records the calls claim.ts makes and replays a
 * configured rowsAffected for the insert. No network, no real Turso — the
 * atomic INSERT OR IGNORE semantics themselves are smoke-verified against the
 * live DB (see plan Task 5), these tests pin the logic and call shapes.
 */
const makeFakeDb = (insertRowsAffected: number) => {
  const calls: Record<string, unknown>[] = [];
  const db = {
    delete: (table: unknown) => {
      calls.push({ op: "delete", table });
      return {
        where: (condition: unknown) => {
          calls.push({ condition, op: "where" });
        },
      };
    },
    insert: (table: unknown) => {
      calls.push({ op: "insert", table });
      return {
        values: (value: unknown) => {
          calls.push({ op: "values", value });
          return {
            onConflictDoNothing: () => ({
              rowsAffected: insertRowsAffected,
            }),
          };
        },
      };
    },
  };
  return { calls, db: db as unknown as Db };
};

describe(claimVoucher, () => {
  it("claims successfully when the insert wins (rowsAffected 1)", async () => {
    const { calls, db } = makeFakeDb(1);
    const result = await claimVoucher(
      db,
      "warmindo-titik-temu",
      "TX-1",
      1_800_000_000
    );

    expect(result).toStrictEqual({ ok: true });
    expect(
      calls.some((c) => c.op === "insert" && c.table === claims)
    ).toBeTruthy();
    const values = calls.find((c) => c.op === "values")?.value as {
      tid: string;
      tx: string;
      exp: number;
    };
    expect(values.tid).toBe("warmindo-titik-temu");
    expect(values.tx).toBe("TX-1");
    expect(values.exp).toBe(1_800_000_000);
  });

  it("stamps claimed_at with the current unix seconds", async () => {
    const { calls, db } = makeFakeDb(1);
    const before = Math.floor(Date.now() / 1000);
    await claimVoucher(db, "warmindo-titik-temu", "TX-1", 1_800_000_000);

    const values = calls.find((c) => c.op === "values")?.value as {
      claimedAt: number;
    };
    expect(values.claimedAt).toBeGreaterThanOrEqual(before);
    expect(values.claimedAt).toBeLessThanOrEqual(Math.floor(Date.now() / 1000));
  });

  it("rejects with reason 'claimed' when the insert loses (rowsAffected 0)", async () => {
    const { db } = makeFakeDb(0);
    const result = await claimVoucher(
      db,
      "warmindo-titik-temu",
      "TX-1",
      1_800_000_000
    );
    expect(result).toStrictEqual({ ok: false, reason: "claimed" });
  });
});

describe(releaseClaim, () => {
  it("deletes the claim row so a retry can succeed", async () => {
    const { calls, db } = makeFakeDb(1);
    await releaseClaim(db, "warmindo-titik-temu", "TX-1");

    const del = calls.find((c) => c.op === "delete");
    expect(del?.table).toBe(claims);
    expect(calls.some((c) => c.op === "where")).toBeTruthy();
    // retry after release wins again
    const result = await claimVoucher(
      db,
      "warmindo-titik-temu",
      "TX-1",
      1_800_000_000
    );
    expect(result).toStrictEqual({ ok: true });
  });
});

// keep vi import referenced for future test doubles
