# Handoff — api-route v1 alignment (2026-11-23)

Latest session (read this first): the `/api/v1/*` route-versioning commit (`46e9431`) claimed
"pos-app needs no code change" — that was wrong. The eden treaty type DID pick up the new
paths (which is why `tsc` failed loudly), the hardcoded call sites did not. Fixed in this
session, pre-deploy:

- `apps/pos-app/src/lib/auth/{cloud,startup,pin}.ts`: every `eden.api.X` → `eden.api.v1.X`
  (23 call sites; auth, merchants, outlets, registers, staff, devices, startup).
- `apps/pos-app/src/lib/assets/upload.ts`: presign path → `/api/v1/assets/presign-upload`.
- `apps/pos-app/src-tauri/src/lib.rs`: baresync `api_base_url` → `{base}/api/v1/sync/v1`
  (server prefix `/api/v1/sync/v1` is correct — module v1 + baresync protocol v1; client was
  the stale side).
- Verified: pos-app vitest **403/403 (51 files)**, `tsc` clean, ultracite clean on touched
  files; sync contract `generate:sync:check` in-sync; api + pos-app drizzle migrations
  current (no pending); api treaty = `@repo/api` paths `App` export (api-client package is
  the HOTSPOT client, unrelated to eden).
- Follow-up fix (same day, owner-verified on device): Google login on the prod APK failed
  with `ApiError: {}` and ZERO requests reached the worker (`wrangler tail` + Cloudflare
  firewall events both empty; Bot Fight Mode off; Chrome on the device opened the site).
  Root cause: the Android webview's `globalThis.fetch` to external origins dies before
  reaching the server on release builds. Fix: `eden.ts` authFetcher and `sse.ts` transport
  now use `@tauri-apps/plugin-http`'s fetch (Rust-proxied; upload.ts already did).
  `sse-transport.test.ts` mocks the plugin module (lazy closure, NOT vi.stubGlobal).
  Device-verified: `google/native` → 200, merchants/list → 200, `[AUTH:GOOGLE_EXCHANGE_SUCCESS]`.
- APK state: only `apps/pos-app/sakti-pos-prod.apk` (arm64) contains this fix and is what the
  user runs. The earlier 5 `sakti-pos-prod-{arm64,armv7,x86,x86_64,universal}.apk` are STALE
  (pre-fix) — rebuild all targets only when the user asks.
- Pending: `bun run deploy` (user runs — covers business-DB migrations + api + ai + HOTSPOT
  worker + smoke). API + AI are already live and healthy (worker probes + real device login
  200 through them); deploy refreshes them with the current code.
- Deploy note: `packages/deploy/deploy.ts` now ALSO deploys the hotspot worker
  (seed + secrets + smoke at hotspot.hieka.id) — one command deploys everything.
- Follow-up fix #2 (same day): onboarding failed at sync with server 500
  `sync_unknown` on the deployed worker only. Root cause FOUND via the
  `sync_failed` cause-chain logging: **Cloudflare Workers free plan caps
  subrequests at 50 per invocation**, and one `/status` (or `/pull`) ran
  ~57 sequential queries (auth + 28 tables × readLatestRow/readRows) —
  dying deterministically at `wallets` (table #25). Never reproducible on
  dev (local workerd/turso not limited). THE FIX: baresync's
  `createDrizzleSyncRepository` went builder-based — table configs return
  drizzle query BUILDERS (not promises); the repository collects all
  statements per operation and executes them via `db.batch` (one HTTP call)
  when the dialect exposes batch (libsql ✅), falling back to sequential
  await for dialects without it (better-sqlite3 etc. — local, no limit).
  `apps/api` passes `db` into the repository. Subrequest math now: ≤3 per
  sync operation. Vendor test suite 97/97, api 142/142, tsc clean both.
  Files: `vendor/baresync/packages/baresync/src/server/drizzle.ts`,
  `.../__test__/drizzle.test.ts`,
  `packages/create-baresync/.../templates/server/src-db/v1/sync-repository.ts`,
  `examples/inventory-json-polling/.../sync-repository.ts` (vendor lockfile
  touched by the install), `apps/api/src/sync/service.ts` (28 configs) +
  `routes.ts` (sync_failed logging). apps/api resolves baresync via
  `file:` dep → `dist/` — REBUILD vendor package (`bun run build` in
  vendor/baresync/packages/baresync) + root `bun install` after any vendor
  src edit, or the api keeps consuming stale types.
  NOT verified yet: live device run after deploy (Task 7 of
  docs/plans/2026-11-23-baresync-batch-snapshots.md — the plan doc has the
  full task list + follow-ups: requestedTables pull optimization, onboarding
  retry staff-duplication bug, request-log status-200 artifact).
  Repro tooling: `bun --env-file=../../packages/deploy/.env --preload
  /tmp/bun-cf-shim.ts /tmp/repro-status.mjs` pattern (shim stubs
  `cloudflare:workers` env + resolves `@sync-contract/*` to real files).
- Test data cleanup: the remote business DB's onboarding junk (merchant
  Warmindo Titik Temu + outlet + 3 staff + user/sessions) was DELETED via
  libsql client; `hotspot_tenants` seed row deliberately kept (deploy smoke
  depends on it). `schema_migrations` now tracks all 4 drizzle files.
- Test-batch gotcha: another agent session was concurrently working on
  hotspot vouchers in a separate tree — it did NOT touch apps/api, but two
  agents deploying the same api worker can swap it mid-flight; coordinate
  deploys.
- turbo gotcha: `@repo/api-client:build` and other typecheck tasks replay STALE cache hits
  after dep bumps; a failing typecheck on pos-app treaty may just be a replayed cache — check
  the actual call sites before trusting the error shape.

---

# Handoff (archived) — dompet-wallets session context

Scope of this document: everything from the session that shipped the **dompet-wallets** OpenSpec
change (wallets + wallet ledger + server-side startup seeding + shift integration), end to end.
**That work is complete, device-verified by the user, and committed.** There are no open threads
from it. Anything else in the repo (e.g. hotspot/hotspot-admin commits on main after the dompet
commits) is unrelated work — **do not touch it**.

Commits from this session (both on `main`):

- `478a25f` feat(dompet): wallets with server-side startup seeding, ledger, and shift integration
- `d475f15` refactor(dompet): default cash wallet renamed Laci Kas → Tunai

---

## 1. Project & environment

- Repo `/home/eekrain/CODE/sakti-pos`, bun monorepo.
- `apps/pos-app` — Tauri 2 Android app (pkg `com.sakti_dev.sakti_pos`), SolidJS + Kobalte/corvu +
  TanStack query wrapped by `useDrizzleQuery`. Local DB is SQLite via drizzle (baresync).
- `apps/api` — Elysia API, runs via `wrangler dev` (auto-reloads on save).
- `packages/sync-contract` — paired synced schemas + generated sync contracts (vendored baresync).
- Dev Turso server: `http://127.0.0.1:8080`. Query it with `bun -e` + `@libsql/client` (run from
  `apps/api` so the dependency resolves).
- Device via adb. `scripts/dev` option 2 = clear-data rebuild. Use `--no-watch` on `tauri dev`
  when you don't want rebuild loops.
- Inspect the device DB: `adb shell "run-as com.sakti_dev.sakti_pos cat baresync.db" > /tmp/opencode/device-baresync.db`
  then open with libsql client.

## 2. User working directives (non-negotiable)

- **Native Edit/Write tools only** to modify files. NEVER python/node/sed/heredoc/Bun.write to
  edit files. (This was slipped on 3+ occasions — do not repeat.)
- **Never hand-write migration SQL.** Edit the paired schemas, then `bun run generate:sync` →
  drizzle-kit generates the migrations.
- **Commit only when the user explicitly says so.** Conventional commits; observed scopes:
  `feat(pos-app)`, `fix(sync)`, `chore(openspec)`, `feat(dompet)`, `refactor(dompet)`.
- The user is impatient — minimal exploration, execute immediately.
- `.vscode/sessions.json` is editor noise: exclude from commits (it is also biome-ignored now, so
  it can't block the pre-commit hook).

### Tooling gotchas

- `rg -r` is the **replace** flag, not recursive — using `-rn` garbles output display (twice).
  Use `rg -n` / `rg -l` (recursive is default).
- `bun test` (bun's runner) has **cross-file `vi.mock` pollution** in this repo (pre-existing;
  inventory+orders pair errors too). The real suite is **`bun run test` = vitest**.
- Biome/ultracite at the repo ROOT also covers `apps/api` — a pos-app-local lint run is not
  sufficient before committing (the pre-commit hook runs repo-wide).

## 3. Money convention

- All amounts are integers in **minor units** (rupiah × 100).
- `formatRupiah()` takes **rupiah** — always divide minor units by 100 first. (A 100× display bug
  in shift-close `differenceLabel` was found and fixed this way.)

## 4. Sync pipeline (adding/changing synced tables) — the master gotcha

`packages/sync-contract/sync.config.ts` is the master table list. Adding a table requires ALL of:

1. Edit paired schemas: `packages/sync-contract/src/local-synced-schema.ts` +
   `packages/sync-contract/src/api-synced-schema.ts`.
2. Add table to `sync.config.ts`, then `bun run generate:sync` → creates dated
   `generated/<date>/` contract.
3. Register table in `apps/api/src/sync/service.ts` tables registry.
4. Pin/update the contract path in `apps/api/src/sync/__test__/registry.test.ts`.
5. Bump the `include_str!` contract path in `apps/pos-app/src-tauri/src/lib.rs`.

Wallets sit at contract index 23/24 (FK order: after `cash_shifts`). Contract currently used:
`generated/2026-10-05/`.

## 5. What was built (dompet-wallets)

### Data model

- `wallets` + `wallet_transactions` tables in both paired schemas; migrations
  `0003_mature_grim_reaper.sql` (src-tauri) and `0003_yummy_red_hulk.sql` (api); dev Turso pushed.
- `orders.walletId` — soft reference (no FK), stamped at checkout.
- Client data layer: `apps/pos-app/src/db/wallets.ts` — ledger reads (keyset pagination 50/page +
  cursor), `applyWalletMovement` / `applyWalletReconciliation` (signed variance) /
  `applyWalletTransfer` (atomic pair) / `applySaleDeposit` / `resolveSaleWallet` (read-only, logs
  a miss) / `saveWallet` / `deactivateWallet` (last-cash guard) / `getWalletNameMap` /
  `getTransferCounterparties`.

### User decisions that shaped the design

1. Full merge — shift money math reads the **wallet ledger**, not its own totals.
2. Wallet balance is a **synced LWW column**; reconciliation self-heals drift.
3. Setoran (deposit to bank) at shift close: YES.
4. Wallet mapping: cash → default **Tunai** wallet; `qris_static`/`qris_dynamic` → QRIS wallet.
   No e-wallet/debit wallets. Deposit amount = **`order.total`** — change is funded by
   over-tender (subtracting change was a real bug, caught and fixed).
5. Default cash wallet name is **"Tunai"** (renamed from "Laci Kas" in `d475f15`; dev Turso row
   renamed with a bumped `sync_updated_at` so devices pull it).

### Server-side /startup seeding (replaced ALL client seeding)

- `POST /api/startup` (`apps/api/src/startup/`): authenticated, outlet-scoped,
  access-verified; step registry `ensure_default_wallets` (Tunai, always) + `ensure_qris_wallet`
  (reads synced payment settings); transactional, idempotent; logs
  `{lvl, origin:"API", msg:"startup applied"|"startup noop", applied, outlet_id, user_id}` to
  `logs/api.log`.
- Client `apps/pos-app/src/lib/auth/startup.ts`: localStorage flag
  `sakti:startup:done:{outletId}` (written on success only). First run per device+outlet is
  **blocking** (1 retry, then degraded; gated via `isStartupReady` "Menyiapkan…" splash in
  AuthProvider). Later runs fire-and-forget. Every success chains `runStartupSync()` so wallets
  land before home renders.
- The old client-side seeding (`ensureOutletWallets`, `seedWalletsForActiveOutlet`,
  deterministic helpers, WalletSeedGate, QRIS-toggle hook) was **deleted**.

### Shift integration

- `openShift` reconciles the Tunai wallet to the declared float ("Modal awal shift"; skipped on
  match). `closeShift` writes a reconciliation + optional setoran transfer pair.
- `getShiftWindowTotals` / `getDrawerSnapshot` read the ledger + balance; shift-open screen shows
  "Tercatat di laci" + variance warning.
- Checkout deposits `order.total * 100` at the tail of the order transaction; order failure rolls
  the wallet write back.

### UI

- Dompet hub + Riwayat page (`apps/pos-app/src/pages/transactions/dompet/`: sticky day headers,
  wallet filter, "Muat lagi", transfer counterparties), Masuk/Keluar/Transfer sheets,
  `WalletPicker`.
- Settings: `SectionDompet` + "Kelola Dompet" nav (deactivate guard).
- Home shift-card wallet strip; shift-close setoran section + summary; "Selesai" navigates home.
- Register shift-gate waits on `useDrizzleQuery`'s `fetching` accessor (stale-cache race used to
  redirect to shift-open after Buka Shift).

### Misc fixes shipped along the way

- Home Dompet tile route fixed (`/setting` → `/transactions/dompet`); NAV_MAP/FLOW_ROUTES in
  `lib/ui/shell-config.ts` cover dompet paths.
- `differenceLabel` 100× formatting fix.
- `PickerField` `createdLabel` (shows inline-created name instead of UUID) + product-form
  `refetchCategories` after create.

## 6. Verification state at handoff

- pos-app **203/203** vitest (23 files), api **77/77**, `tsc` clean, ultracite **0 errors**.
- Device-verified by the user end to end: seeding, sales deposits (net of change), uang keluar,
  transfer, close + setoran, riwayat, float reconciliation.
- `openspec list` → no active changes. Main specs updated: `openspec/specs/wallets/spec.md` (new,
  11 requirements), revised `openspec/specs/cash-shifts/spec.md` + `cash-shift-ux/spec.md`.
- Change archived at `openspec/changes/archive/2026-10-05-dompet-wallets/`.

## 7. Logging rules (project-wide, enforced)

- Read `openspec/APP-LOGGING-DOCS.md` before suggesting log filters. Dompet additions: **WALLET**
  domain + `[AUTH:STARTUP_*]` rows (incl. an API startup section).
- TS logs via `apps/pos-app/src/lib/logger.ts`; Rust via the `log` crate → `tauri-plugin-log`.
- `WALLET` is in `LOG_FILTER` in `logs/capture-adb-logcat.sh`.
- **Mandatory**: when finishing a fix/feature, update `LOG_FILTER` for the exact path so the next
  user capture is useful. If a new log prefix was added, update
  `openspec/APP-LOGGING-DOCS.md` in the same change.
- Prefer PID-scoped logcat; JS logs often appear under a blank tag — grep the structured prefix:

```bash
PID="$(adb shell pidof -s com.sakti_dev.umkmsmart | tr -d '\r')" && adb logcat -v brief --pid="$PID" | grep --line-buffered -iE '\[(JS|RUST)\] \[(PHOTO|ASSET|SYNC|DB|UI|PRINTER|AUTH|POS|SETTINGS|WALLET):'
```

## 8. Nothing pending from this session

All tasks done, specs synced, change archived, commits landed. If the user reports a new issue,
start fresh — do not assume unfinished dompet work.
