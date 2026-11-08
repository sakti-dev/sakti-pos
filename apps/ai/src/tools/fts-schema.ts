import { type Client } from "@libsql/client";

/**
 * FTS bootstrap for the recipes tool — per-engine DDL, deliberately OUTSIDE
 * drizzle-kit push (drizzle cannot express either syntax, and the two
 * engines reject each other's FTS):
 *
 * - "fts5" (local sqld): external-content virtual table + sync triggers.
 *   Engine-maintained sync — the AI worker stays pure-read.
 * - "turso" (Turso Cloud Rust/Tantivy): USING fts index, engine-maintained.
 *   Local sqld CANNOT parse this DDL (probed) — ensureFts must not throw;
 *   callers degrade to LIKE matching.
 *
 * Everything is idempotent (IF NOT EXISTS); re-running is free.
 */

export type FtsMode = "fts5" | "turso";

const FTS5_DDL = [
  `CREATE VIRTUAL TABLE IF NOT EXISTS recipes_fts USING fts5(
     name, content='cooking_recipes', content_rowid='rowid'
   )`,
  `CREATE TRIGGER IF NOT EXISTS recipes_fts_ai AFTER INSERT ON cooking_recipes BEGIN
     INSERT INTO recipes_fts(rowid, name) VALUES (new.rowid, new.name);
   END`,
  `CREATE TRIGGER IF NOT EXISTS recipes_fts_ad AFTER DELETE ON cooking_recipes BEGIN
     INSERT INTO recipes_fts(recipes_fts, rowid, name) VALUES ('delete', old.rowid, old.name);
   END`,
  `CREATE TRIGGER IF NOT EXISTS recipes_fts_au AFTER UPDATE ON cooking_recipes BEGIN
     INSERT INTO recipes_fts(recipes_fts, rowid, name) VALUES ('delete', old.rowid, old.name);
     INSERT INTO recipes_fts(rowid, name) VALUES (new.rowid, new.name);
   END`,
];

const TURSO_DDL = [
  `CREATE INDEX IF NOT EXISTS recipes_fts_idx ON cooking_recipes USING fts (name)`,
];

/**
 * Apply the FTS DDL for the given mode. Never throws — a failed/unavailable
 * FTS layer is a graceful degradation (callers fall back to LIKE), not a
 * hard error. Returns whether the DDL fully applied.
 */
export async function ensureFts(client: Client, mode: FtsMode): Promise<boolean> {
  const ddl = mode === "turso" ? TURSO_DDL : FTS5_DDL;
  try {
    for (const stmt of ddl) {
      await client.execute(stmt);
    }
  } catch {
    // Wrong engine for this mode (e.g. USING fts on sqld) or transient
    // unavailability — degraded matching is the contract, not a crash.
    return false;
  }
  if (mode === "fts5") {
    // External-content tables start EMPTY: backfill with the official
    // rebuild command (re-reads cooking_recipes entirely). Idempotent by
    // definition — a manual `INSERT INTO recipes_fts ... SELECT` corrupts
    // the index on the next 'delete' protocol call (probed on sqld).
    await client.execute(`INSERT INTO recipes_fts(recipes_fts) VALUES ('rebuild')`);
  }
  return true;
}
