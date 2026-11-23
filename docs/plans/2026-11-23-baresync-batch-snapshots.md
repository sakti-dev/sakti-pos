# Baresync Batch Snapshots — Workers Subrequest Limit Fix

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Make `/api/v1/sync/v1/{status,pull}` and push chunks execute their per-table queries as ONE batched database call each, so a deployed Cloudflare Worker never hits the 50-subrequests-per-invocation limit (today: ~57 queries per `/status`, deterministic 500 at `wallets`, table #25).

**Architecture:** `createDrizzleSyncRepository`'s per-table config stops returning executed promises and starts returning **drizzle query builders** (lazy, thenable). The repository collects all builders in table order and executes them via `db.batch()` when the dialect provides it (libsql/d1 — the HTTP dialects where the subrequest limit applies), falling back to sequential `await` (builders are thenable — identical behavior) for dialects without `batch` (better-sqlite3 etc., which are local anyway and never hit the limit). Push chunks batch their upserts/deletes the same way.

**Tech Stack:** drizzle-orm 0.45.2 (`db.batch(): Promise<unknown[]>` confirmed on libsql session), @libsql/client 0.17/0.18 (HTTP batch = 1 subrequest), vendored `vendor/baresync` (bun test, biome, tsconfig per package).

---

## Root cause evidence (why this design)

- `wrangler tail` + `sync_failed` logging (apps/api/src/sync/routes.ts, deployed): cause = `"Error: Too many subrequests by single Worker invocation."`
- Workers free plan: 50 subrequests/invocation. `/status` = 1–2 auth queries + 28 tables × 2 queries (`readLatestRow`, `readRows`) ≈ 57 → dies at query ~50 = `wallets` (table #25). Deterministic.
- Never reproduced on dev (local workerd/turso dev not limited) or from laptop (no worker invocation).
- Secondary finding: `applyPushChanges` runs `upsertRow` **per row** — a catalog push will hit the same limit once merchants have real data. Fixed by this plan too.
- Secondary finding: `request-log` records sync errors as `status: 200` (baresync returns a raw `Response`; `set.status` never updates). Do not trust the tail's status line — trust `sync_failed`.

## Design rules (agreed with owner)

1. Batch is **built-in default** in baresync — not a sakti-pos-side workaround.
2. NO dual-mode/legacy config path. The callback shape is cut: `readLatestRow`/`readRows`/`upsertRow`/`softDeleteRow` return **builders**, not promises. Fallback-to-sequential is dialect capability detection (`db.batch` missing), not a legacy mode.
3. Statement order inside a batch = current sequential order (table registry order = FK order; rows in change order). Batch executes statements sequentially → FK safety preserved.
4. Standing repo rules apply: native edit tools only (no sed/heredoc on repo files), commit only on owner's explicit go, update `openspec/HANDOFF.md` in the same session, CodeGraph index after file changes (`cd vendor/baresync && codegraph index` — scoped index exists).

## Blast radius (verified via scoped CodeGraph + greps)

| Site | Change |
|---|---|
| `vendor/baresync/packages/baresync/src/server/drizzle.ts` | core rewrite (Task 2) |
| `vendor/baresync/packages/baresync/src/server/__test__/drizzle.test.ts` | config shape update (Task 3) |
| `vendor/baresync/packages/baresync/src/server/__test__/` others | run + fix fallout (Task 4) |
| `vendor/baresync/packages/create-baresync/src/templates/server/src-db/v1/sync-repository.ts` | shape update (Task 5) |
| `vendor/baresync/examples/inventory-json-polling/apps/server/src/db/v1/drizzle-helper/sync-repository.ts` | shape update (Task 5) |
| `apps/api/src/sync/service.ts` | 28 table configs → builder returns (Task 6) |
| NOT touched | `apps/api/src/sync/routes.ts` (repository surface unchanged), `apps/api/src/sync/__test__/` (registry/chunking/cooking/sync-auth don't touch config shape), `apps/ai`, `apps/hotspot-api`, `apps/pos-app` (client side), sync contract/migrations |
| Follow-up (non-blocking) | hosted baresync skill docs (`server.md`/`source.md` at baresync.hieka.id), upstream sync to `sakti-dev/baresync` |

---

### Task 1: Probe `db.batch` behavior (evidence before code)

**Files:**
- Create (scratch, throwaway): `/tmp/probe-batch.mjs`
- Run inside: `vendor/baresync` workspace (has drizzle + better-sqlite3 available? verify resolution from `vendor/baresync/packages/baresync`)

**Step 1: Write the probe**

```js
// /tmp/probe-batch.mjs — run from vendor/baresync/packages/baresync
import { drizzle } from "drizzle-orm/libsql";
import { createClient } from "@libsql/client";
import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
import { eq, getTableColumns, desc, sql } from "drizzle-orm";

const client = createClient({ url: "file:/tmp/probe-batch.db" });
const db = drizzle({ connection: { url: "file:/tmp/probe-batch.db" } });
const outlets = sqliteTable("outlets", { id: text("id").primaryKey(), merchantId: text("merchant_id") });
const wallets = sqliteTable("wallets", { id: text("id").primaryKey(), outletId: text("outlet_id"), syncUpdatedAt: integer("sync_updated_at") });
await client.execute("create table if not exists outlets (id text primary key, merchant_id text)");
await client.execute("create table if not exists wallets (id text primary key, outlet_id text, sync_updated_at integer)");

// join-select builder identical in shape to the wallets projection
const q1 = db.select(getTableColumns(wallets)).from(wallets)
  .innerJoin(outlets, eq(wallets.outletId, outlets.id))
  .where(eq(outlets.merchantId, "m1"))
  .orderBy(sql`${wallets.syncUpdatedAt} DESC`).limit(1);
const q2 = db.select().from(outlets).where(eq(outlets.merchantId, "m1"));
const q3 = db.insert(wallets).values({ id: "w1", outletId: "o1", syncUpdatedAt: 1 }).onConflictDoUpdate({ target: wallets.id, set: { syncUpdatedAt: 2 } });

console.log("has batch:", typeof db.batch === "function");
const results = await db.batch([q1, q2, q3]);
console.log("batch results lengths:", results.map(r => Array.isArray(r) ? r.length : typeof r));
// also: does a bare builder resolve on its own (fallback path)?
const solo = await db.select().from(outlets);
console.log("sequential thenable OK:", solo.length >= 0);
```

**Step 2: Run**

Run: `cd vendor/baresync/packages/baresync && bun /tmp/probe-batch.mjs`
Expected: `has batch: true`, three result entries (arrays), no throw. If `db.batch` rejects join statements or positional mapping is wrong, STOP and redesign (fallback: batch via `client.batch` raw SQL built from `toSQL()`).

**Step 3: Record findings** in this file under "Probe result" (append below).

---

### Task 2: Rewrite `vendor/baresync/packages/baresync/src/server/drizzle.ts`

**Files:**
- Modify: `vendor/baresync/packages/baresync/src/server/drizzle.ts`

**Step 1: Change the config + repo types**

- `DrizzleSyncTableConfig`:
  - `readLatestRow(input: { scopeId: string }): SyncQuery<TReadRow[]>` — returns builder, NOT `Promise<TReadRow | null>`
  - `readRows(input: { cursorTimestamp: number; scopeId: string }): SyncQuery<TReadRow[]>`
  - `upsertRow(row: TWriteRow): SyncQuery<unknown>` — returns builder
  - `softDeleteRow(input: { id: string; syncUpdatedAt: number; updatedAt: string }): SyncQuery<unknown>` — returns builder
  - `buildRow` unchanged (pure)
- New shared type:

```ts
import type { SQL } from "drizzle-orm";

/**
 * A drizzle query builder for one sync statement. Builders are thenable
 * (awaiting executes the statement — the sequential fallback path for
 * dialects without `db.batch`) and batchable (all dialects with a batch
 * session accept them as `BatchItem`).
 */
export type SyncQuery<T> = PromiseLike<T> & { getSQL(): SQL };
```

**Step 2: Add the batch-or-sequential runner + feature detection**

```ts
type BatchCapableDb = { batch?: (queries: unknown[]) => Promise<unknown[]> };

function hasBatch(db: unknown): db is BatchCapableDb & Record<string, unknown> {
  return typeof (db as BatchCapableDb).batch === "function";
}

/**
 * Execute sync statements in table order. One `db.batch` call = one HTTP
 * subrequest (Cloudflare Workers: 50-subrequest limit per invocation made
 * the per-table sequential form die at query #50 on /status and /pull).
 * Dialects without batch (better-sqlite3, …) await builders one by one —
 * builders are thenable, so behavior is identical to the old sequential loop.
 */
async function runSyncStatements(
  db: unknown,
  queries: SyncQuery<unknown[]>[]
): Promise<unknown[][]> {
  if (queries.length === 0) return [];
  if (hasBatch(db)) {
    const results = await (db as BatchCapableDb).batch!(queries);
    return results as unknown[][];
  }
  const results: unknown[][] = [];
  for (const query of queries) {
    results.push(await query);
  }
  return results;
}
```

**Step 3: Rewrite `readTableSnapshots`**

- Collect per table, IN REGISTRY ORDER: `latest` builder = `tableConfig.readLatestRow({ scopeId })`, `rows` builder = `tableConfig.readRows({ cursorTimestamp, scopeId })`.
- Interleave into one `queries` array: `[latest₁, rows₁, latest₂, rows₂, …]` and remember indices per table.
- One `runSyncStatements` call; map positional results: latest → `rows[0] ?? null` → `latestCursorCandidate`; rows → `splitSyncRows(rows)`.
- Return shape unchanged (`{ changes, latestCursorRows }`).

**Step 4: Rewrite `applyPushChanges`**

- Keep the current iteration contract: tables in `options.tables` key order (== FK upsert order), changedRows then deletedIds per table.
- `buildRow` each changed row (throwing validators still reject before any write — now before the whole batch, strictly safer).
- Collect `upsertRow(buildRowResult)` + `softDeleteRow(...)` builders into one array; empty → return early with the same ack shape.
- One `runSyncStatements(db, statements)` call; discard positional results (ack is built from the request, unchanged).
- NOTE: batch failure is all-or-nothing per chunk — strictly better than today's partial-write-then-throw; the idempotency guard already handles client retries.

**Step 5: Typecheck**

Run: `cd vendor/baresync && bun run typecheck`
Expected: FAILS in `__test__/drizzle.test.ts` + example + template consumers (they still await/return promises). `drizzle.ts` itself must be clean.

**Step 6: Commit (on owner go):** `refactor(baresync): batch sync snapshots — builder-based table config`

---

### Task 3: Update `drizzle.test.ts` configs

**Files:**
- Modify: `vendor/baresync/packages/baresync/src/server/__test__/drizzle.test.ts`

**Step 1:** For each of the three table configs (`locations`, `items`, `stockCounts`): `readLatestRow`/`readRows`/`upsertRow`/`softDeleteRow` drop `async` and the internal `await`; `readLatestRow` returns the builder directly (null-ification moves into the repository).

**Step 2:** Run: `cd vendor/baresync && bun test packages/baresync/src/server/__test__/drizzle.test.ts`
Expected: PASS. If a test asserts on call ordering/timing of the old callbacks, adapt the assertion to the builder-collection contract (builders are created in the same order).

---

### Task 4: Full vendor server suite + typecheck

**Step 1:** Run: `cd vendor/baresync && bun test packages/baresync/src/server`
Expected: all files pass. Fix fallout in `handlers.test.ts` / `server.test.ts` / `simulation.test.ts` / `push-fixtures.test.ts` — these exercise the repo through configs, so they inherit the shape fix from Task 3's pattern; `dialect-matrix.test.ts` is type-only assertions — extend if the new `SyncQuery` type needs a dialect assertion.

**Step 2:** Run: `cd vendor/baresync && bun run typecheck`
Expected: only the example + template failures left (Task 5).

**Step 3:** Commit (on owner go): `test(baresync): server suite on builder-based sync config`

---

### Task 5: Template + example consumers

**Files:**
- Modify: `vendor/baresync/packages/create-baresync/src/templates/server/src-db/v1/sync-repository.ts` (2 tables: `lists`, `todos`)
- Modify: `vendor/baresync/examples/inventory-json-polling/apps/server/src/db/v1/drizzle-helper/sync-repository.ts` (2 tables: `locations`, `items`)

**Step 1:** Same transform as Task 3 per config.
**Step 2:** Run: `cd vendor/baresync && bun run typecheck`
Expected: PASS.
**Step 3:** Run: `cd vendor/baresync && bun test packages/baresync/src/server` (re-run to confirm no template/example leakage into package tests).
**Step 4:** Commit (on owner go): `refactor(baresync): template + example on builder-based sync config`

---

### Task 6: `apps/api/src/sync/service.ts` — 28 table configs

**Files:**
- Modify: `apps/api/src/sync/service.ts` (registry spans ~line 102 → 2040; one config block per table)

**Step 1:** Per table config (28 blocks), transform:
- `readLatestRow: async ({ scopeId }) => { const [row] = await db…limit(1); return row ?? null; }` → `readLatestRow: ({ scopeId }) => db…limit(1)` (return the builder; repository null-ifies)
- `readRows: ({ cursorTimestamp, scopeId }) => db…` → drop `async`/`await` (already returns the builder once `await` removed)
- `upsertRow: async (row) => { await db.insert… }` → `upsertRow: (row) => db.insert…` (return builder)
- `softDeleteRow: async ({ id, syncUpdatedAt, updatedAt }) => { await db.update… }` → return builder
- `buildRow` blocks: untouched

Transform rule: remove `async` + the `await` keyword + any now-unused braces; queries stay byte-identical otherwise. Apply with `patch` per config block (native tools only — repo rule), a few tables per call.

**Step 2:** Run: `cd apps/api && bunx tsc --noEmit`
Expected: 0 errors. (`SyncQuery` structural type must accept libsql builders — if libsql's builder type lacks `getSQL` variance, loosen `SyncQuery` to `PromiseLike<T[]> & { getSQL?: SQL }`? NO — verify first; `getSQL()` exists on all select/insert/update builders.)

**Step 3:** Run: `cd apps/api && bun run test`
Expected: 142/142 (existing suite; `sync_failed` wrapper in routes.ts already landed).

**Step 4:** Run: `cd /home/eekrain/CODE/sakti-pos && bunx ultracite check apps/api/src/sync/service.ts` (biome-clean).

**Step 5:** `cd vendor/baresync && codegraph index && cd ../.. && codegraph index` (refresh scoped indexes after edits).

**Step 6:** Commit (on owner go): `refactor(api): sync table configs on builder-based baresync repository`

---

### Task 7: Deploy + live verification (OWNER runs)

**Step 1:** Owner: `bun run deploy` (from repo root — includes migrations + secrets + hotspot worker; verify no unrelated voucher-agent tree got mixed in: `git status --short` first).
**Step 2:** Owner: retry onboarding on device (`pm clear` first), let polling run ≥3 cycles (~90 s).
**Expected evidence:**
- `wrangler tail umkm-smart-api --format pretty`: NO `sync_failed` lines; `/sync/v1/status` entries with `ms` lower than today's ~250–450 (batch collapses ~57 queries into 1–2 calls).
- Device: `[SYNC:POLLING_STARTED]`, no `[SYNC:FAILED]`, onboarding reaches home, server-seeded wallets visible (Riwayat/Dompet shows Tunai).
- Subrequest math: status = auth(1–2) + batch(1) ≤ 3 ≪ 50.

**Step 3:** If a 500 still appears: read `sync_failed` `chain` in tail — the deepest message is the real cause (this is exactly the case the logging was added for).

---

### Task 8: Docs + handoff (same session as Task 7 verification)

**Step 1:** Update `openspec/HANDOFF.md` — new section: batch snapshots shipped, root cause (Workers subrequest limit), probe/repro pointers, staff-duplication onboarding-retry bug noted as open client-side issue (NOT fixed here).
**Step 2:** Update hosted baresync skill references (`server.md`, `source.md` at baresync.hieka.id) — config shape is now builder-based; template/example updated in lockstep. (Follow-up; repo docs in the vendored skill dir: `references/baresync-in-sakti-pos.md` add a "batch mode" fact.)
**Step 3:** Upstream: sync `vendor/baresync` changes to `sakti-dev/baresync` (owner-driven; changes are in-tree only until then).

---

## Open items intentionally NOT in scope

- Onboarding retry re-runs `staff/create` (duplicate owner staff rows on retry) — client-side idempotency bug, logged for a separate change.
- `request-log` misreporting sync error status as 200 (raw `Response` return skips `set.status`) — cosmetic logging artifact, logged for a separate change.
- Pull `requestedTables` optimization (build statements only for requested tables) — natural follow-up once batching lands; NOT in this plan to keep the diff reviewable.
