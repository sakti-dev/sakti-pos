import { createClient } from "@libsql/client";

// Probe: Turso-native FTS syntax (CREATE INDEX ... USING fts + fts_match)
// on local `turso dev` (sqld). If this works locally, we can use the same
// syntax on Turso cloud — one code path for both.
const c = createClient({ url: "http://127.0.0.1:8082" });

const fmt = (r: { columns: string[]; rows: unknown[][] }): string =>
  JSON.stringify(
    r.rows.map((row) => Object.fromEntries(r.columns.map((col, i) => [col, row[i]])))
  );

const steps: Array<[string, string]> = [
  [
    "create-table",
    `CREATE TABLE IF NOT EXISTS probe (id TEXT PRIMARY KEY, name TEXT NOT NULL)`,
  ],
  [
    "create-fts-index",
    `CREATE INDEX IF NOT EXISTS probe_fts_idx ON probe USING fts (name)`,
  ],
  [
    "insert",
    `INSERT INTO probe (id, name) VALUES
       ('r1', 'Ayam Bawang Putih Goreng'),
       ('r2', 'Ayam Bakar Madu'),
       ('r3', 'Matcha Latte')`,
  ],
  ["match", `SELECT id, name FROM probe WHERE fts_match(probe_fts_idx, 'ayam goreng')`],
  ["match-reversed", `SELECT id, name FROM probe WHERE fts_match(probe_fts_idx, 'goreng ayam')`],
  ["match-prefix", `SELECT id, name FROM probe WHERE fts_match(probe_fts_idx, 'gor*')`],
  ["match-no-hit", `SELECT id, name FROM probe WHERE fts_match(probe_fts_idx, 'sambal')`],
  [
    "match-scored",
    `SELECT id, name, fts_score() as score FROM probe WHERE fts_match(probe_fts_idx, 'ayam goreng') ORDER BY fts_score() DESC`,
  ],
  ["drop-index", `DROP INDEX IF EXISTS probe_fts_idx`],
  ["drop-table", `DROP TABLE IF EXISTS probe`],
];

for (const [label, sqlText] of steps) {
  try {
    const r = await c.execute(sqlText);
    console.log(`${label}: OK ${r.rows.length > 0 ? fmt(r as never) : "(0 rows)"}`);
  } catch (error) {
    console.log(`${label}: FAIL ${String(error).slice(0, 160)}`);
  }
}
process.exit(0);
