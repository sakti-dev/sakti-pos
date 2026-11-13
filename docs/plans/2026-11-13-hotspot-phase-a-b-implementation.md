# Hotspot Phase A+B Implementation Plan (monorepo merge → router-hosted portal)

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Move the verified umkm-hotspot MVP into the sakti-pos monorepo (Phase A), then
switch the guest portal to the router-hosted MikroTik-standard layout with CORS-enabled
public API (Phase B).

**Architecture:** Hotspot stays a SEPARATE Cloudflare Worker (`apps/hotspot-api`, custom domain
`hotspot.hieka.id`, worker name `umkm-hotspot-api` so existing secrets/domain persist). Tenant
config moves from the `TENANTS_JSON` var to `hotspot_tenants` rows in the sakti business Turso
DB (schema in a new `packages/hotspot-db`, NOT in the sync contract). Guest portal becomes
router-hosted: the Solid SPA builds a `login.html` variant, native pages (`alogin`/`status`/
`error`) are generated with the shared theme, all pushed to the router's `flash/hotspot/`.

**Tech Stack:** Bun workspaces + turbo, Elysia v2 RC, drizzle-orm ^0.45.2 + drizzle-kit
(aligned to sakti api versions), vitest ONLY (never `bun test` — user mandate),
@cloudflare/vitest-plugin for worker tests, Solid 2.0 RC portals SPA, wrangler deploy via
`packages/deploy`.

**Spec:** `docs/plans/2026-11-13-hotspot-platform-design.md` (§8 revision supersedes portal
hosting). Source repo: `/home/eekrain/CODE/umkm-hotspot` — copy from its WORKING TREE, not
HEAD (uncommitted `already_claimed` work is live-deployed and must move too).

---

## Ground rules for every task

- Tests: `vitest run` only. TDD where behavior changes (write failing test first).
- Commit after every task. Tree must be green (`turbo run test -F @repo/hotspot-api...`
  plus full `bun run test`) before commit.
- Router work: load `umkm-hotspot-development` skill first; `/system identity print` is
  ALWAYS the first command in any router session; abort if identity ≠ expected.
- No secrets in repo or replies: router password, `VOUCHER_SECRET`, `TURSO_AUTH_TOKEN`,
  `TUNNEL_API_PASS`, Turso URL all live in `.dev.vars` / `packages/deploy/.env` — [REDACTED] elsewhere.
- Two-sided changes (router + worker) are declared explicitly and worked in parallel.

---

### Task 1: Copy the code into sakti-pos and rename packages

**Files:**
- Create: `apps/hotspot-api/` ← umkm `apps/api` (minus `node_modules`, `dist`, `.turbo`, `.wrangler`, `.dev.vars`, `.agents`, `.claude`, `.vscode`)
- Create: `apps/hotspot-portal/` ← umkm `apps/portals` (minus `node_modules`, `dist`, `.turbo`)
- Create: `packages/voucher-core/` ← umkm `packages/voucher-core` (minus `node_modules`, `dist`, `.turbo`)
- Create: `packages/api-client/` ← umkm `packages/api-client` (minus `node_modules`, `dist`, `.turbo`)

**Step 1: Copy with exclusions**

```bash
cd /home/eekrain/CODE/sakti-pos
rsync -a --exclude node_modules --exclude dist --exclude .turbo --exclude .wrangler \
  --exclude .dev.vars --exclude .agents --exclude .claude --exclude .vscode \
  /home/eekrain/CODE/umkm-hotspot/apps/api/ apps/hotspot-api/
rsync -a --exclude node_modules --exclude dist --exclude .turbo \
  /home/eekrain/CODE/umkm-hotspot/apps/portals/ apps/hotspot-portal/
rsync -a --exclude node_modules --exclude dist --exclude .turbo \
  /home/eekrain/CODE/umkm-hotspot/packages/voucher-core/ packages/voucher-core/
rsync -a --exclude node_modules --exclude dist --exclude .turbo \
  /home/eekrain/CODE/umkm-hotspot/packages/api-client/ packages/api-client/
```

NOTE: `.dev.vars` is NOT copied — it is recreated from live values by hand in Task 7
(never commit it; it stays in `.gitignore`).

**Step 2: Rename packages + workspace imports**

Rename in each new `package.json`:
- `@umkm-hotspot/api` → `@repo/hotspot-api`
- `@umkm-hotspot/portals` → `@repo/hotspot-portal`
- `@umkm-hotspot/voucher-core` → `@repo/voucher-core`
- `@umkm-hotspot/api-client` → `@repo/api-client`

Then sed every source/test import: `@umkm-hotspot/` → `@repo/` across the four new trees:

```bash
grep -rl '@umkm-hotspot/' apps/hotspot-api apps/hotspot-portal packages/voucher-core packages/api-client \
  | xargs sed -i 's|@umkm-hotspot/|@repo/|g'
```

**Step 3: Install + typecheck**

```bash
bun install   # updates lockfile with new workspaces
bunx tsc --noEmit -p apps/hotspot-api   # expect: may fail on drizzle version (Task 2 fixes)
```

**Step 4: Commit**

```bash
git add apps/hotspot-api apps/hotspot-portal packages/voucher-core packages/api-client package.json bun.lock
git commit -m "feat(hotspot): move umkm-hotspot MVP into monorepo (worker, portal, voucher-core, api-client)"
```

---

### Task 2: Align hotspot-api drizzle to sakti versions and get tests green

Known risk: umkm uses `drizzle-orm 1.0.0-rc.5`; sakti api uses `^0.45.2`. The hotspot-api
client (`src/db/client.ts` comment says "v1 RC single-object form") may need adaptation.

**Files:**
- Modify: `apps/hotspot-api/package.json` (drizzle-orm → `^0.45.2`, drizzle-kit → sakti api's exact version)
- Modify: `apps/hotspot-api/src/db/client.ts` if the drizzle call shape differs
- Modify: `apps/hotspot-api/vitest.config.mts` only if plugin wiring breaks

**Step 1:** Swap versions, `bun install`.

**Step 2:** Run the worker test suite:

```bash
bun run test -F @repo/hotspot-api   # or: cd apps/hotspot-api && vitest run
```

Expected: all umkm tests pass (they were 82/82-class suites across packages; any failure
here is a drizzle-shape issue — fix `createDb` call form until green). If `drizzle({ client })`
is unsupported in 0.45, use the positional form `drizzle(client)`.

**Step 3:** Same for portal/voucher-core/api-client:

```bash
cd packages/voucher-core && vitest run && cd ../..
cd packages/api-client && vitest run && cd ../..
cd apps/hotspot-portal && vitest run && cd ../..
```

Expected: PASS (portal lib tests 20/20-class, voucher-core codec tests green).
Known landmine to clean while here: `apps/hotspot-portal/src/routes/[tid]/__test__/claim.test.tsx`
is RED by design and pollutes test infra (`vi.stubGlobal` without unstub, `isolate:false`).
Fix the stub hygiene; if the test still fights the pivot-shaped UI, DELETE it — the design it
tests is superseded (§8). Do not ship a permanently-RED test.

**Step 4:** Full battery: `bun run test && bun run typecheck && bun run lint` at repo root.

**Step 5: Commit**

```bash
git commit -am "fix(hotspot): align drizzle versions with sakti api, green test battery"
```

---

### Task 3: Lint/format adaptation (ultracite 7.6.2 vs umkm's oxlint/oxfmt)

**Step 1:** `bunx ultracite fix` from repo root (lint-staged will also run it on commit).

**Step 2:** Fix anything unfixable manually (expected: import order, minor oxfmt-vs-biome diffs).

**Step 3:** `bun run lint` → green.

**Step 4: Commit** `git commit -am "style(hotspot): adapt moved code to repo lint config"`.

---

### Task 4: Create `packages/hotspot-db` (tenant/voucher/account/claim schema)

Design §3. Plain server-side tables — **must NOT touch `packages/sync-contract`** (device
sync contract stays clean; hotspot tables never reach devices).

**Files:**
- Create: `packages/hotspot-db/package.json` (name `@repo/hotspot-db`, drizzle-orm `^0.45.2`)
- Create: `packages/hotspot-db/src/schema.ts` — `hotspotTenants`, `hotspotVouchers`,
  `hotspotAccounts` (columns exactly per design §3: tenants incl. `secret`, `router_host`,
  `router_rest_url`, `api_user`, `api_password`, `template_id`, `branding` json, `status`;
  vouchers incl. `payload`, `sig`, `tx` UNIQUE, `dur`, `max_splits`, `expires_at`, `nonce`,
  `status`, `claimed_at`; accounts incl. `username`, `password`, `device_hint`)
- Create: `packages/hotspot-db/src/claims.ts` — port umkm's `claims` table verbatim
  (composite PK `tid`+`tx`, `claimed_at`, `exp`) — the atomic-claim mechanism depends on it
- Create: `packages/hotspot-db/src/index.ts` — re-export
- Test: `packages/hotspot-db/test/schema.test.ts` — assert table shapes/column names snake_case
  and the composite PK exists (structural test, no DB needed)

**Step 1:** Write the schema test (RED). **Step 2:** Write schema until green.

**Step 3: Wire into sakti api drizzle config** — Modify
`apps/api/drizzle.config.ts`: add `path.resolve(__dirname, "../../packages/hotspot-db/src/index.ts")`
to the `schema` array.

**Step 4: Guard the sync contract:**

```bash
bun run generate:sync:check && bun run generate:sync:doctor
```
Expected: no diff (hotspot tables absent from device contract).

**Step 5: Commit** `git commit -m "feat(hotspot): hotspot-db schema package (tenants, vouchers, accounts, claims)"`.

---

### Task 5: Generate migration for hotspot tables

**Step 1:** `cd apps/api && bunx drizzle-kit generate` (the `migrate:server` script).

**Step 2:** Inspect the new `apps/api/drizzle/<ts>_*` SQL: creates `hotspot_tenants`,
`hotspot_vouchers`, `hotspot_accounts`, `claims` — nothing else touched.

**Step 3:** Confirm the deploy pipeline's migration applier handles this file (it applies all
`drizzle/` migrations already — the sakti business DB gets the tables on next deploy).

**Step 4: Commit** `git commit -m "feat(hotspot): migration — hotspot_* + claims tables on business Turso"`.

---

### Task 6: Tenant config from DB (kill `TENANTS_JSON`)

**Files:**
- Modify: `apps/hotspot-api/src/routes/tenant.ts`, `apps/hotspot-api/src/routes/split.ts`
  (tenant lookup: JSON var → `hotspot_tenants` row by `slug`, mapping fields:
  `routerHost`→`router_host`, `restBaseUrl`→`router_rest_url`, `apiUser`→`api_user`,
  `maxSplits`→ hardcoded 3 or a tenants column if needed)
- Modify: `apps/hotspot-api/src/index.ts` (drop `TENANTS_JSON` env usage)
- Modify: `apps/hotspot-api/wrangler.jsonc` (remove `TENANTS_JSON` from vars + test env)
- Create: `apps/hotspot-api/scripts/seed-tenant.ts` — upsert `warmindo-titik-temu` row;
  ALL sensitive values (`secret`, `api_password`, Turso URL) from env/`.dev.vars`, never literals

**Step 1 (TDD):** Update `apps/hotspot-api/test/tenant.test.ts` + `split.test.ts` to a
DB-backed fixture (in-memory libsql or the existing test DB pattern) asserting: unknown slug
→ 404; seeded slug → config + split works.

**Step 2:** Run → RED. **Step 3:** Refactor until green. **Step 4:** Full suite green.

**Step 5: Commit** `git commit -m "feat(hotspot): tenant config from hotspot_tenants table (TENANTS_JSON removed)"`.

---

### Task 7: Recreate `.dev.vars` + wrangler vars (hand-done, values from live sources)

**Step 1:** `apps/hotspot-api/.dev.vars` — recreate with live values: `TURSO_DATABASE_URL`
(sakti BUSINESS Turso URL from `packages/deploy/.env`), `TURSO_AUTH_TOKEN`,
`VOUCHER_SECRET` (existing pilot value), `TUNNEL_API_PASS`.
**Step 2:** `wrangler.jsonc` vars: keep custom domain route + R2 SPA bucket + worker name
`umkm-hotspot-api` (secrets + domain survive because the name is unchanged).
**Step 3:** `bun run dev` in hotspot-api → `curl localhost:8787/api/v1/tenant/warmindo-titik-temu/config`
→ 200 from DB (after local DB points at business Turso or test fixture).

---

### Task 8: Wire hotspot deploy into `packages/deploy`

**Files:**
- Modify: `packages/deploy/env.ts` — add hotspot env vars (Turso business URL/token,
  `HOTSPOT_VOUCHER_SECRET`, `HOTSPOT_TUNNEL_API_PASS` — all secret-class)
- Modify: `packages/deploy/deploy.ts` — after the api worker step: run secrets
  (`wrangler secret put` only when values changed is out of scope — set idempotently), then
  `wrangler deploy` in `apps/hotspot-api`, then smoke: `GET https://hotspot.hieka.id/api/v1/tenant/warmindo-titik-temu/config` → 200
- Note: `hotspot_tenants` seed runs here too (Task 6 script) after migrations

**Step 1:** Implement. **Step 2:** DRY-RUN against staging naming first if unsure; the deploy
script is destructive-adjacent — announce before first real run.
**Step 3: Commit** `git commit -m "feat(deploy): hotspot worker step in deploy pipeline"`.

---

### Task 9: Archive the old repo + root scripts

**Step 1:** sakti root `package.json`: add `"hotspot:voucher": "bun apps/hotspot-api/scripts/gen-voucher.ts"`.
**Step 2:** umkm-hotspot README: prepend "ARCHIVED 2026-11-13 — moved to sakti-pos
(apps/hotspot-api, apps/hotspot-portal); live worker unchanged (same name/domain)."
Commit that in the umkm repo (it stays local-reference only).
**Step 3:** sakti commit: `git commit -m "chore(hotspot): root voucher script + archive pointers"`.

---

### Task 10: Phase A live verification (user-assisted, on the rig)

**Step 1:** `bun run deploy` → confirm: migrations applied (hotspot_* tables exist in business
Turso), tenant seed row present, hotspot worker deployed, smoke 200.
**Step 2:** `bun run hotspot:voucher` → new QR + URL.
**Step 3:** User scans on a captive device → claim → split → connect → internet works
(full MVP flow, previously proven — must survive the merge unchanged).
**Step 4:** Record results in `docs/runbooks/` (new `hotspot-platform.md` runbook skeleton:
topology, worker, DB, deploy, template push — pointer to skill `references/pilot-network.md`
for router specifics).

---

## Phase B — router-hosted portal

### Task 11: CORS on public endpoints (TDD)

**Files:** Modify `apps/hotspot-api/src/index.ts` (or a shared cors plugin) +
`apps/hotspot-api/test/*.test.ts`.

**Step 1 (RED):** tests: `OPTIONS /api/v1/split` → 204 with `access-control-allow-origin`;
actual POST responses carry the header. Permissive origin is ACCEPTED (defense = HMAC;
design §8 security note).
**Step 2:** Implement (manual header injection keeps the worker lean — no new dep unless
`@elysia/cors` is already available in the workspace).
**Step 3:** Green → deploy → curl preflight from a browser-origin to confirm live.
**Step 4: Commit** `git commit -m "feat(hotspot): CORS on public /api/v1 endpoints"`.

### Task 12: Router-hosted SPA build variant (`login.html`)

**Files:**
- Modify: `apps/hotspot-portal/vite.config.ts` — second mode (`--mode router`): plain static
  build (no prerender/server), `base: "/"`, API base URL baked via env
  (`VITE_API_BASE=https://hotspot.hieka.id`)
- Create: `apps/hotspot-portal/scripts/build-router.mts` — runs the build, renames
  `dist/index.html` → `dist/login.html`, prints total size

**Step 1:** Implement; `bun run build:router`. **Step 2:** Size gate: total `dist/` ≤ ~1.5 MB
(hEX lite free flash ~3 MB — budget stated in design §8). If over: strip the router variant
down to landing+claim+status views (defer heavy views from this build).
**Step 3:** Local smoke: `python3 -m http.server -d dist 8080` → open `/login.html` → SPA boots,
scan/claim flow reaches the live API (CORS from `http://localhost` — dev sanity only).
**Step 4: Commit** `git commit -m "feat(hotspot-portal): router-hosted build variant (login.html)"`.

### Task 13: Native themed pages generator (`alogin`/`status`/`error` + `theme.css`)

**Files:**
- Create: `apps/hotspot-api/scripts/generate-portal/` (or a shared script location) —
  templates for `alogin.html`, `status.html`, `error.html`, `redirect.html`, `logout.html`,
  `css/theme.css`, driven by tenant `name`/branding
- Test: assert generated HTML CONTAINS literal `$(username)`, `$(uptime)`,
  `$(bytes-in-nat)`, `$(session-time-left)`, `$(link-logout)`, `$(link-login-only)` —
  RouterOS vars MUST survive (they are substituted by the router at serve time)

**Step 1 (TDD):** generator tests RED → implement → green.
**Step 2:** Theme: same design tokens as the SPA (§8) — standalone `css/theme.css`,
system-font fallback (cloud fonts unreachable pre-auth).
**Step 3: Commit** `git commit -m "feat(hotspot): themed native portal page generator"`.

### Task 14: Portal push script (router upload)

**Files:** Create `apps/hotspot-api/scripts/push-portal.ts` — FTP upload of
`login.html + assets/ + native pages` → router `flash/hotspot/` (credentials from env;
retry-once pattern — FTP occasionally fails once, then succeeds).

**Step 1:** Implement. **Step 2:** Smoke against `warmindo` (identity check first!)
→ fetch `http://192.168.1.1/login.html` from an unauthenticated device → themed SPA serves.
**Step 3: Commit** `git commit -m "feat(hotspot): portal push script (FTP to router)"`.

### Task 15: Phase B live verification + docs

**Step 1:** Unauth device joins TITIK TEMU → captive intercept → themed `login.html` (not CF SPA).
**Step 2:** Printed-credentials path: native login form → connect → `alogin` handoff with
`$(username)` → internet.
**Step 3:** Scan-claim path: QR → SPA → API (walled garden) → split → connect.
**Step 4:** `status.html` themed: uptime/bytes/session-time-left visible, logout works.
**Step 5:** Update runbook + `umkm-hotspot-development` skill (new layout, push script,
worker/DB location). Commit.

---

## Out of scope (later phases, per design §7)

Identity + dashboard (B), template variants + branding editor (C), monitoring (D),
onboarding .rsc generator (E). The pilot keeps manual onboarding until E.
