/**
 * Apply pending business-DB migrations to the remote DB. Non-destructive:
 * applied files are tracked in a `schema_migrations` table and skipped,
 * so this is safe to run on every deploy.
 *
 * Connection settings come from apps/api/.env.prod (loaded via bun's
 * --env-file flag — see the db:api:migrate script in the root package.json):
 *   BUSINESS_TURSO_DATABASE_URL=libsql://...        (required)
 *   BUSINESS_TURSO_AUTH_TOKEN=...                   (required for remote DBs)
 *
 * Run from the repo root:  bun run db:api:migrate
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@libsql/client";

const here = import.meta.dir;
const url = process.env.BUSINESS_TURSO_DATABASE_URL;
const authToken = process.env.BUSINESS_TURSO_AUTH_TOKEN;

if (!url) {
  console.error(
    "[db:api:migrate] BUSINESS_TURSO_DATABASE_URL missing — is apps/api/.env.prod set?"
  );
  process.exit(1);
}
console.log(`[db:api:migrate] target: ${url}`);
console.log(`[db:api:migrate] token: ${authToken ? "set" : "MISSING"}`);

const client = createClient({ url, authToken });

// ── 1. Migration tracking table ─────────────────────────────────────
await client.execute(`CREATE TABLE IF NOT EXISTS schema_migrations (
  filename TEXT PRIMARY KEY NOT NULL,
  applied_at INTEGER NOT NULL
)`);

const applied = new Set(
  (
    (await client.execute("SELECT filename FROM schema_migrations"))
      .rows as unknown as { filename: string }[]
  ).map((r) => r.filename)
);

// ── 2. Apply pending migrations in order ────────────────────────────
const drizzleDir = join(here, "..", "drizzle");
const files = readdirSync(drizzleDir)
  .filter((f) => f.endsWith(".sql"))
  .sort();

const pending = files.filter((f) => !applied.has(f));
if (pending.length === 0) {
  console.log("[db:api:migrate] nothing to apply — DB is up to date");
} else {
  console.log(
    `[db:api:migrate] ${pending.length}/${files.length} migration(s) pending...`
  );
}

for (const file of pending) {
  const sql = readFileSync(join(drizzleDir, file), "utf8");
  const statements = sql
    .split("--> statement-breakpoint")
    .map((s) => s.trim())
    .filter(Boolean);
  let skipped = 0;
  for (const [i, statement] of statements.entries()) {
    try {
      await client.execute(statement);
    } catch (error) {
      // Idempotent DDL: an object that already exists means the DB was
      // provisioned before this tracking table existed — skip, don't fail.
      if (/already exists|duplicate column/i.test(String(error))) {
        skipped += 1;
        continue;
      }
      console.error(
        `[db:api:migrate] FAILED ${file}#${i + 1}: ${statement.slice(0, 80)}...`
      );
      console.error(String(error));
      process.exit(1);
    }
  }
  await client.execute({
    sql: "INSERT INTO schema_migrations (filename, applied_at) VALUES (?, ?)",
    args: [file, Date.now()],
  });
  console.log(
    `[db:api:migrate] applied ${file} (${statements.length} statements, ${skipped} already present)`
  );
}

// ── 3. Verify ────────────────────────────────────────────────────────
const tables = await client.execute(
  `SELECT name FROM sqlite_master
   WHERE type = 'table'
     AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'
     AND name NOT LIKE '\\_\\_turso%' ESCAPE '\\'
     AND name NOT IN ('__drizzle_migrations', 'schema_migrations')
   ORDER BY name`
);
console.log(`[db:api:migrate] done — ${tables.rows.length} table(s) present`);
