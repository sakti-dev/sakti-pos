import { and, eq } from "drizzle-orm";

import type { Db } from "./db/client";
import { claims } from "./db/schema";

export type ClaimAttempt = { ok: true } | { ok: false; reason: "claimed" };

/**
 * Atomically claim a voucher. The composite PK (tid, tx) + ON CONFLICT DO
 * NOTHING makes exactly one concurrent claim win — `rowsAffected === 0` means
 * someone else claimed it first (see design doc §5).
 */
export const claimVoucher = async (
  db: Db,
  tid: string,
  tx: string,
  exp: number
): Promise<ClaimAttempt> => {
  const res = await db
    .insert(claims)
    .values({
      claimedAt: Math.floor(Date.now() / 1000),
      exp,
      tid,
      tx,
    })
    .onConflictDoNothing();

  return res.rowsAffected === 0
    ? { ok: false, reason: "claimed" }
    : { ok: true };
};

/** Release a claim after a failed router call so the voucher stays retryable. */
export const releaseClaim = async (
  db: Db,
  tid: string,
  tx: string
): Promise<void> => {
  await db.delete(claims).where(and(eq(claims.tid, tid), eq(claims.tx, tx)));
};
