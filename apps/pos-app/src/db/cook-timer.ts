import { asc, eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { createLogger } from "~/lib/utils";
import { db, TABLE } from "./index";

/**
 * Batch cooking timer state — LOCAL-ONLY (never synced). Rows exist only
 * while a session runs: lifted batches stay visible (dimmed) until the cook
 * taps "Sesi selesai", which wipes every row of the session. Countdowns are
 * derived from timestamps, never from tick accumulation, so app restarts
 * re-derive everything for free.
 *
 * Design: docs/plans/2026-11-24-batch-cook-timer-design.md
 */

const cookTimerLogger = createLogger({
  domain: "COOK_TIMER",
  module: "cook-timer",
});

export type CookTimerBatchRow = typeof TABLE.cookTimerBatches.$inferSelect;

export interface CookTimerSession {
  activeCount: number;
  /** Active batches first (enteredAt asc), then lifted (liftedAt asc). */
  batches: CookTimerBatchRow[];
  dishName: string;
  liftedCount: number;
  targetMillis: number;
}

/** Millis left until the batch hits its target (<= 0 means target reached). */
export function remainingMs(
  batch: Pick<CookTimerBatchRow, "enteredAt" | "targetMillis">,
  now: number = Date.now()
): number {
  return batch.enteredAt + batch.targetMillis - now;
}

const STALE_AFTER_MISS_MS = 24 * 3_600_000;

export async function startSession(
  input: { dishName: string; targetMillis: number },
  now: number = Date.now()
): Promise<CookTimerBatchRow> {
  const [row] = await db
    .insert(TABLE.cookTimerBatches)
    .values({
      id: uuidv7(),
      dishName: input.dishName,
      targetMillis: input.targetMillis,
      label: "Batch 1",
      enteredAt: now,
      status: "active",
      liftedAt: null,
    })
    .returning();
  cookTimerLogger.info("session_started", {
    dishName: input.dishName,
    targetMillis: input.targetMillis,
    batchId: row.id,
  });
  return row;
}

export async function addBatch(
  now: number = Date.now()
): Promise<CookTimerBatchRow> {
  const existing = await db
    .select()
    .from(TABLE.cookTimerBatches)
    .orderBy(asc(TABLE.cookTimerBatches.enteredAt));
  const label = `Batch ${existing.length + 1}`;
  const template = existing.at(0);
  const [row] = await db
    .insert(TABLE.cookTimerBatches)
    .values({
      id: uuidv7(),
      dishName: template?.dishName ?? "Masakan",
      targetMillis: template?.targetMillis ?? 0,
      label,
      enteredAt: now,
      status: "active",
      liftedAt: null,
    })
    .returning();
  cookTimerLogger.info("batch_added", { batchId: row.id, label });
  return row;
}

/** Active batches first (enteredAt asc), lifted batches after (liftedAt asc). */
export async function activeSession(): Promise<CookTimerSession | null> {
  const rows = await db
    .select()
    .from(TABLE.cookTimerBatches)
    .orderBy(asc(TABLE.cookTimerBatches.enteredAt));
  if (rows.length === 0) {
    return null;
  }
  const active = rows.filter((row) => row.status === "active");
  const lifted = rows
    .filter((row) => row.status !== "active")
    .sort((a, b) => (a.liftedAt ?? 0) - (b.liftedAt ?? 0));
  const first = rows[0];
  return {
    dishName: first.dishName,
    targetMillis: first.targetMillis,
    batches: [...active, ...lifted],
    activeCount: active.length,
    liftedCount: lifted.length,
  };
}

export async function liftBatch(
  id: string,
  now: number = Date.now()
): Promise<void> {
  await db
    .update(TABLE.cookTimerBatches)
    .set({ status: "lifted", liftedAt: now })
    .where(eq(TABLE.cookTimerBatches.id, id));
  cookTimerLogger.info("batch_lifted", { batchId: id });
}

/** "Sesi selesai": every row of the session is wiped. */
export async function endSession(): Promise<void> {
  await db.delete(TABLE.cookTimerBatches);
  cookTimerLogger.info("session_ended");
}

/**
 * Startup sweep: an active session whose batches ALL missed target by more
 * than 24h is abandoned — delete it so zombie timers never linger.
 * Returns the number of removed rows.
 */
export async function sweepStale(now: number = Date.now()): Promise<number> {
  const rows = await db
    .select()
    .from(TABLE.cookTimerBatches)
    .orderBy(asc(TABLE.cookTimerBatches.enteredAt));
  const stale = rows.filter(
    (row) =>
      row.status === "active" &&
      row.enteredAt + row.targetMillis + STALE_AFTER_MISS_MS < now
  );
  for (const row of stale) {
    await db
      .delete(TABLE.cookTimerBatches)
      .where(eq(TABLE.cookTimerBatches.id, row.id));
  }
  if (stale.length > 0) {
    cookTimerLogger.warn("stale_swept", { count: stale.length });
  }
  return stale.length;
}
