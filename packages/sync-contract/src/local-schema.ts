import { createSyncCursorsTable, createSyncOutboxTable } from "baresync/schema";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const syncOutbox = createSyncOutboxTable();

export const syncCursors = createSyncCursorsTable();

/**
 * Batch cooking timer — local-only (never synced). Rows exist only while a
 * session runs: lifted batches stay visible until "Sesi selesai" wipes the
 * session. See docs/plans/2026-11-24-batch-cook-timer-design.md.
 */
export const cookTimerBatches = sqliteTable("cook_timer_batches", {
  /** uuidv7, generated JS-side. */
  id: text("id").primaryKey(),
  dishName: text("dish_name").notNull(),
  /** Timer target in milliseconds (parsed from the free-unit input). */
  targetMillis: integer("target_millis").notNull(),
  /** Display label, e.g. "Batch 1". */
  label: text("label").notNull(),
  /** Epoch millis when the batch went in — countdown = enteredAt + target - now. */
  enteredAt: integer("entered_at").notNull(),
  /** "active" until lifted or the session ends. */
  status: text("status").notNull().default("active"),
  liftedAt: integer("lifted_at"),
});
