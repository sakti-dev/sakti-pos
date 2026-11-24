import { createStore, produce } from "solid-js/store";
import type { CookTimerBatchRow } from "~/db/cook-timer";

/**
 * UI mirror of the batch cooking timer session. The SQLite rows
 * (db/cook-timer.ts) stay the source of truth — this store is the reactive
 * projection the page renders. Batches are mutated IN PLACE via produce() so
 * a per-second countdown re-render never remounts a card.
 *
 * `meta` holds the session's dish/target and is set the moment the cook
 * presses "Mulai timer" — BEFORE any batch exists (the oil is still heating;
 * Batch 1 is only created when they tap Tambah batch).
 */

export interface CookTimerMeta {
  dishName: string;
  targetMillis: number;
}

export interface CookTimerState {
  batches: CookTimerBatchRow[];
  meta: CookTimerMeta | null;
}

export interface CookTimerStore {
  actions: {
    /** "Mulai timer": session prepared with zero batches. */
    prepareSession: (meta: CookTimerMeta) => void;
    /** Restore from the DB on mount (restart mid-session). */
    restore: (meta: CookTimerMeta, batches: CookTimerBatchRow[]) => void;
    /** Granular insert after the DB write succeeds. */
    addBatch: (batch: CookTimerBatchRow) => void;
    /** In-place lift: only the lifted card re-renders. */
    markLifted: (batchId: string, liftedAt: number) => void;
    /** Full resync from the DB (startup / drain lifts). */
    replaceBatches: (batches: CookTimerBatchRow[]) => void;
    /** "Sesi selesai": wipes meta + batches, page returns to setup. */
    clearSession: () => void;
  };
  state: CookTimerState;
}

export function createTimerStore(): CookTimerStore {
  const [state, setState] = createStore<CookTimerState>({
    meta: null,
    batches: [],
  });

  return {
    state,
    actions: {
      prepareSession(meta) {
        setState({ meta, batches: [] });
      },

      restore(meta, batches) {
        setState({ meta, batches });
      },

      addBatch(batch) {
        setState("batches", (prev) => [...prev, batch]);
      },

      markLifted(batchId, liftedAt) {
        setState(
          "batches",
          (batch) => batch.id === batchId,
          produce((batch) => {
            batch.status = "lifted";
            batch.liftedAt = liftedAt;
          })
        );
      },

      replaceBatches(batches) {
        setState("batches", batches);
      },

      clearSession() {
        setState({ meta: null, batches: [] });
      },
    },
  };
}

export type CookTimerStoreInstance = ReturnType<typeof createTimerStore>;
