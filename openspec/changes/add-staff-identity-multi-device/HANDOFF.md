# Handoff — `add-staff-identity-multi-device`

**Date:** 2026-10-17 (updated after join-flow architecture fix)
**State:** Implementation complete and fully green (API 115/115, pos-app 241/241). On-device E2E (task 7.2) IN PROGRESS — the original D9 pass found three real bugs, all fixed; needs a fresh rebuild + re-run.
**Working tree:** ~105 changed files, **nothing committed** (last commit `d475f15`). The entire feature lives uncommitted in the working tree — treat it as the source of truth. Do NOT reset/checkout/clean (repo rule: uncommitted work is sacred).

## 0. Join-flow architecture (READ FIRST — 6 failed attempts produced this)

The invite-join flow was rebuilt cloud-first after repeated on-device failures ("Staff not found", PIN-gate crash, redirect ping-pong):

1. **Cloud:** `join` mints the device token; `update-own-pin` stores the PIN hash server-side (or an owner reset already did).
2. **Provision — `provisionDeviceScope()` in `src/lib/auth/startup.ts`:** `setScope(merchantId)` → imperative `createSyncClient` (the provider's createEffect only fires on scope CHANGES; a fresh device has NO client without this) → device-token headers → `devices/context` resolves outlet → **blocking baseline sync** (`full_resync` on a cursorless device) pulls the whole merchant scope down.
3. **Local login:** `login(staffId, pin)` verifies against the synced local row. **`loginWithCloudStaff` cloud fallback is GONE from the join page** — cloud-vouched sessions paper over the missing row and dead-end later.

Both join paths provision (PIN-less: after set-pin; has-PIN: before routing to the PIN gate). The PIN gate self-heals: empty roster + persisted join context → provision once → re-read roster. The PIN-pad roster is ONLY synced rows — never seeded from `JoinedStaff` context (a displayed account the DB can't authenticate is the bug, not the fix). Numpad stays hidden ("Memuat data...") until a real account exists; hooks take `Accessor<PinUser | null>` with guarded submits.

On-device bugs fixed this session: (a) `canAccessRoute` denied cashier on every path incl. the redirect fallback → infinite router ping-pong; (b) PIN gate crashed on `currentUser()!.id` with an empty roster; (c) the structural missing-provisioning bug above; (d) Mulai Jualan was a navigational trap — back arrow targeted `/` (kasir-denied) so back always re-entered the register's shift gate (back now targets `/transactions`, and the register's gate only fires on deliberate entry via `location.pathname` check); (e) login/join no longer route by role — **every role lands on the home shell `/`** (`routeForRole` is a constant; `/` is in every role's allowlist). Kasir-facing dashboard tailoring is deferred by design; the route gate still blocks kasir from back-office paths.

---

## 1. What this feature is (final design, after two amendments)

Replaces owner-email-gated multi-device auth with a proper staff identity layer. Read `proposal.md`, `design.md`, and `specs/*/spec.md` in this folder for the normative version — **the paper trail was amended in place and is current**.

### Core model
- **Device tokens** (`sakti_dev_…` prefix, SHA-256 hash in server-only `devices` table) are the only credential a device holds. Two minting paths: owner-exchange (tablet setup, register auto-bound) and staff invite-code join (personal device).
- **Any bound device is a kasir** (D9, reversed mid-flight): a device is a kasir because a person is logged in. The store tablet and a personal phone are the same POS surface. Registers are invisible plumbing (receipt/shift bookkeeping), never a permission.
- **PINs are self-owned.** Temp PINs were removed entirely (`mustChangePin` column dropped from both schemas, contract regenerated to `generated/2026-10-09`, local migration `0006_puzzling_komodo.sql` = `ALTER TABLE staff DROP COLUMN must_change_pin`; dev Turso pushed with `db:push --force`). `staff.pin` is nullable: team members are created PIN-less ("belum aktif") and set their own PIN at invite-join on their phone, or via tablet activation. Owner reset (`staff/update-pin`) stores a *final* PIN — no flags anywhere.
- **Roles:** kasir = sales floor only, locked to `staff.outletId`; supervisor = operational authority (cancel approval, tablet activation, lupa-PIN, reports/menu, close kas); owner = administrative authority (team management, settings). Owner/supervisor on multi-outlet merchants get a home-page **outlet switcher** (hidden for single-outlet merchants and for cashiers) — full operation, context-only switch.
- **Kas lifecycle:** one shared drawer per outlet. "Mulai Jualan" (whoever's first sets modal awal) / "Tutup Kas" (anyone on duty counts and closes; recorded selisih is the accountability). Mid-day cash movements (secure the money, uang penukaran) are **dompet** movements (`cash_in`/`cash_out` on the Tunai wallet) — the drawer count reads the Tunai balance, so they're already accounted for.
- **Worker presence:** no entity. Orders attribute seller/canceller/approver; the PIN gate is the clock-in event; absensi builds on that later (deferred).

### Key flows
- **Join (karyawan phone):** kode undangan (8-char, single-use, 24h) → device token minted → if row PIN-less: set PIN (entry + confirm, single server call, no currentPin) → **auto-login straight into the kasir screen**. If the row already has a PIN (owner reset earlier): route to the PIN gate — entering the app always requires knowing the PIN. `needsPin` is persisted in the joined-staff context so a failed PIN call reopens the form on restart.
- **Tablet activation / lupa PIN (phone-less karyawan):** PIN pad shows "Belum aktif" accounts (dashed, greyed); tapping offers activation gated by an **owner OR supervisor PIN verified locally** (`verifySupervisorPin` against synced `manager|owner` rows — the PIN identifies its author, no selector; same primitive as cancel approval). The staff member then types their own PIN (on-device PBKDF2, outbox sync) and lands in their session. "Lupa PIN?" reuses the same gate.
- **Device context:** `POST /api/devices/context` (device token) resolves outlet — explicit switcher target (403 cross-merchant) → staff row's outlet → merchant's first active — and auto-binds the outlet's first active register, creating "Register 1" on demand. `ensureStartup` calls it whenever localStorage lacks outlet context (fresh joins, cleared storage).
- **Login:** PIN gate on every app open, identical on tablet and phone. Roster = synced active staff; PIN-less rows non-selectable for login.

---

## 2. Where things live (file map)

**Sync contract** (`packages/sync-contract/`)
- `src/api-synced-schema.ts` / `src/local-synced-schema.ts` — staff (pin nullable, no mustChangePin, invite columns), orders (cancelledByStaffId, approvedByStaffId), registers (pairing dropped)
- `generated/2026-10-09/` — **current pinned snapshot**

**API** (`apps/api/`)
- `src/devices/routes.ts` — join (public), **update-own-pin** (initial-set-only: `{newPin}`, 409 if PIN exists, device token, registered BEFORE the session plugin), **context** (outlet+register resolution), register/revoke/list (session)
- `src/devices/service.ts` — token mint/hash/lookup; all tokens resolve to merchant scope
- `src/staff/routes.ts` — create (no PIN for team flow; optional pin = onboarding owner's own), list/encode (`hasPin`), update-pin (final), invite, delete, `/elevate` (owner-only, cloud session mint)
- `src/sync/service.ts` + `src/sync/routes.ts` + `src/sync-auth.ts` — staff rows without mustChangePin; dual sync auth (device token OR grandfathered cloud session)
- `src/startup/routes.ts` — accepts device token or cloud session
- Tests: `src/{staff,devices}/__test__/routes.test.ts`

**POS app** (`apps/pos-app/`)
- `src-tauri/src/lib.rs` — contract pinned to `generated/2026-10-09`; auth plugin (session+device Keystore slots), share plugin
- `src/lib/auth/session.ts` — `login` (no forced-change gate), `loginWithCloudStaff` (cloud fallback), `setStaffPinLocal` (renamed from changeOwnPinLocal), `getActiveStaff` (carries hasPin), outlet context signals
- `src/lib/auth/startup.ts` — `ensureStartup` (async, repairs missing outlet context via devices/context), `switchOutletContext`
- `src/lib/auth/provider.tsx` — gate: unpaired→login; joined+needsPin→join; paired+no session→PIN gate; session→role routes
- `src/lib/auth/device.ts` — JoinedStaff context (has `needsPin?`), DeviceStorage (Keystore device slot)
- `src/lib/auth/cloud.ts` — joinDevice (`hasPin`), updateOwnDevicePin (`{newPin}`), createStaff (optional pin), listTeam (`hasPin`), elevateWithPin
- `src/pages/auth/join/index.tsx` — kode → set-pin → auto-login → kasir; hasPin → PIN gate
- `src/pages/auth/pin/` — `use-pin-auth.ts` (modes: login/authorize/new-pin/confirm-pin; activation + lupa-PIN), `account-selector.tsx` (belum-aktif greying), `right-panel.tsx` (activation card, lupa-PIN link)
- `src/pages/home/components/outlet-switcher.tsx` + `status-plaque.tsx` — switcher (Ganti Outlet pill)
- `src/pages/setting/add-member.tsx` (nama+role only, self-elevates with OwnerPinDialog), `member-detail.tsx` (activation-status badge, reset/self PIN), `components/section-teams.tsx` (clean roster)
- `src/lib/auth/roles.ts` — `canCloseKas` (anyone), cancel policy, route gates
- `src/db/staff.ts` — `verifySupervisorPin` (local manager|owner verification)
- Migrations: `src-tauri/migrations/0006_puzzling_komodo.sql`

---

## 3. Session history (what happened, in order)

1. **Design + proposal + implementation** of the original change (device tokens, invite codes, temp PIN + forced change, team page, cancel approval, PIN-pad login).
2. **Amendment 1 — temp PIN removed (D12):** invite code already carries the join's trust; owner-invented bootstrap PIN was redundant friction and produced the worst UX. `mustChangePin` dropped everywhere; PIN-less staff + tablet activation added; add-member form = nama + role only.
3. **Amendment 2 — any device is a kasir (D9 reversal):** the user rejected the "phone = companion profile" tier (it was agent-invented scope control, not a product decision). Join now ends in the POS; devices/context endpoint; outlet switcher; kas renames.
4. **Four device bugs found via logs, all fixed:**
   - *Sync 500 after schema drop:* API files still imported `generated/2026-10-08` (stale, still had `must_change_pin`) — repointed to 2026-10-09. **Second time this class hit** (2026-10-05→08 before).
   - *Tambah Anggota bounced:* add-member demanded a cloud session on mount; nothing elevated before entering. Fixed: self-elevates with OwnerPinDialog.
   - *update-own-pin 401:* route was registered after `.use(authenticated)` — the plugin 401s device-token-only callers before the handler. Route moved before the plugin. Tests had passed only via mock leakage.
   - *Dead-end profile screen:* the D9 reversal itself.

---

## 4. Critical gotchas (read before touching anything)

1. **Snapshot repinning:** `bunx baresync generate` (in `packages/sync-contract`) creates a NEW dated dir. You must repoint: `src-tauri/src/lib.rs` `include_str!`, AND `apps/api/src/sync/service.ts`, `apps/api/src/startup/routes.ts`, `apps/api/src/sync/__test__/registry.test.ts`. Forgetting = sync 500s selecting dropped columns. This bit twice.
2. **API DB is push-based:** never `drizzle-kit generate` in `apps/api` (it produces bogus duplicates of already-pushed state — if it happens, delete the file + revert `drizzle/meta/_journal.json` by hand). Use `bunx drizzle-kit push --force` (needs `--force` for column drops; interactive prompt fails without a TTY).
3. **POS app DOES use migrations:** drizzle-kit generate writes real SQL into `src-tauri/migrations/` applied by the baresync plugin at startup.
4. **Elysia route ordering:** `.use(authenticated)` 401s everything registered after it without a cloud session. Device-token routes (join, update-own-pin, context) MUST be registered BEFORE it. Their tests must set `mockValidateSession.mockResolvedValue(null)` and be runnable in isolation.
5. **`vi.clearAllMocks()` does NOT reset implementations** — mockReturnValue/mockResolvedValue leak across tests (bit three times: devices update-own-pin, join page, bun -t isolation check). When a test passes suspiciously, run it with `-t "name"` alone.
6. **Test import paths from `__test__/` dirs need `../`** (bit twice: add-member, outlet-switcher).
7. **JS changes need an APK rebuild; API changes need a server restart.** When the user reports issues, check both + `logs/app.log` / `logs/api.log` first.
8. **Test runners:** API = `bun test`; pos-app = vitest (`bun run test` in apps/pos-app — bun test fails on .tsx there).
9. **Hash formats:** API `hashPin` = PBKDF2 `saltHex:hashHex` (32:64 hex); `hashDeviceToken` = plain 64-hex SHA-256. A shared contract test pins the PIN format.
10. **Logging rules (AGENTS.md):** new prefixes go into `openspec/DOCUMENTED-LOG-PREFIX.md`; `logs/capture-adb-logcat.sh` LOG_FILTER already covers whole domains (AUTH/TEAM/POS/…), so domain reuse needs no filter edit.
11. **API server:** wrangler dev on :3001; Turso dev at `http://127.0.0.1:8080` (sqld must be running). App default API host: `http://192.168.1.2:3001`.

---

## 5. Current verified state (as of handoff)

- `bun test` (apps/api): **115/115**
- `bun run test` (apps/pos-app, vitest): **219/219**
- `tsc --noEmit` both packages: clean
- `bun x ultracite check`: clean
- `openspec validate add-staff-identity-multi-device`: valid

**Dev environment state:** owner tablet registered (device `01a11f63-825b-77aa-b7c5-aec4070ea3cc`), nisa's phone joined (staff `01a11f6d-c64b-7004-aa1e-d5fca784ff5c`, PIN set successfully), karyawan created PIN-less via the new form. Merchant `01a11121-7a10-708a-964a-d508f8430ec7`, outlet `01a11121-b4ef-7364-b057-b2c8c4e34f2d`, owner staff `01a11121-d31b-72ed-a24d-75c5ec34ccc7`. Log captures: `logs/app.log`, `logs/api.log`.

**NOTE:** task 7.2 found and fixed: router ping-pong (roles gate), PIN-gate null crash, and the structural missing-provisioning bug (§0). The §9 D9-reversal flows (fresh join both paths, PIN gate, activation, switcher, kas) still need a clean on-device pass after an APK rebuild — server side needs no restart unless API files changed since.

## 5b. Google OAuth native sign-in (2026-11-07, separate session — uncommitted)

The browser+deep-link Google path is GONE, replaced by `tauri-plugin-google-auth` (native Credential Manager on Android, plugin pinned `=0.6.0-rc.5` Rust + npm):

- **Flow now:** login/register "Masuk dengan Google" → plugin `signIn()` (on-device account picker, scopes openid/email/profile, client ID from `VITE_GOOGLE_CLIENT_ID` in `apps/pos-app/.env`) → idToken → `POST /api/auth/google/native` (`jose` verifies JWKS + aud `GOOGLE_CLIENT_ID` from `.dev.vars`, email_verified) → find-or-create user → `narvik.createSession` → `{ sessionToken, user }` → `AuthStorage.saveToken` → `continueAfterAuth()` (merchant-picker or onboarding).
- **Deleted:** API `/google` authorize + `/google/callback` HTML deep-link page + `/google/exchange` opaque-code route, `apps/api/src/lib/oauth.ts` (arctic), `tempOAuthCodes` table (dropped via `bun run db:push`), provider.tsx deep-link handling, Rust `sakti-pos-dev://auth` branch in `route_deep_link` (deep-link plugin STAYS — snapshot export URLs still ride it), `google-oauth-callback` event.
- **User prerequisites (blocker for on-device test):** Google Cloud Console needs a **Web application** OAuth client (ID shared by app `.env` + API `.dev.vars`) and an **Android** OAuth client (package `com.sakti_dev.umkmsmart`, debug SHA-1 `4A:16:C4:26:16:BF:4F:D9:06:26:09:C7:9E:DF:AC:F7:22:32:91:C1`); add test users while consent screen is in Testing.
- **Verified:** API 139/139 (5 new `/google/native` route tests), pos-app vitest 343/343, tsc + ultracite clean, host `cargo check` green in the nix devShell. NOTE: vitest reports 2 pre-existing unhandled `ResizeObserver is not defined` errors from other uncommitted pages (home/goods-receipt/laporan tests) — not from this change.
- Logging: `[AUTH:GOOGLE_SIGNIN_*]` / `[AUTH:GOOGLE_EXCHANGE_SUCCESS]` documented in `openspec/DOCUMENTED-LOG-PREFIX.md`; LOG_FILTER already captures `[AUTH:`.
- **Kotlin bump gotcha:** the plugin's Android Kotlin needs metadata ≥2.2 — `gen/android/build.gradle.kts` KGP bumped 1.9.25 → **2.2.20** (the 1.9 compiler fails `compileReleaseKotlin` with "metadata version 2.2.0"). `kotlinOptions jvmTarget 1.8` still works, only deprecated. **`tauri android gen` template regeneration will overwrite this bump — re-apply after regen.** Full APK verified: `nix develop -c bash scripts/build-apk` → signed `apps/pos-app/sakti-pos.apk` (distrobox NOT needed for this build; the nix devShell SDK/NDK/JDK worked).
- APK built with `VITE_GOOGLE_CLIENT_ID` still EMPTY — fill `apps/pos-app/.env` before the on-device Google test, rebuild once after.
- **Rebrand (2026-11-07): package renamed `com.sakti_dev.sakti_pos` → `com.sakti_dev.umkmsmart`** (user decision, to match the Google Cloud Android client + product direction). Changed: `tauri.conf.json` identifier `com.sakti-dev.umkmsmart`, android namespace/applicationId, Kotlin java dirs moved to `java/com/sakti_dev/umkmsmart/` (all 18 main + 4 test kt files' package/import lines), plugin pref keys (`umkmsmart_auth_token_store`/`_v1`), proguard files, `Theme.umkmsmart` styles, launcher label "UMKM Smart", Rust PLUGIN_IDENTIFIER constants + snapshot paths, vendor image-pipeline lib.rs, scripts/dev + local-db-studio (+test) + capture-adb-logcat.sh (`i_dev\.umkmsmart` excludes), AGENTS.md + DOCUMENTED-LOG-PREFIX adb commands, printer-receipt spec. NOT changed: crate/lib `sakti_pos_lib` (`System.loadLibrary` — must match Cargo), deep-link scheme `sakti-pos-dev://`, APK filename `sakti-pos.apk`. Android target caches wiped before rebuild. **Devices: the new package installs as a separate app — old app + its local data stay until manually uninstalled; rebrand-era devices rejoin/re-login fresh.**

---

## 6. Pending work

1. **Task 7.2 — on-device E2E** (checklist in `tasks.md` §7.2): fresh join → auto-login into kasir; PIN gate on reopen; tablet activation + lupa PIN; add-member self-elevation; outlet switcher (needs a 2nd outlet); Mulai Jualan/Tutup Kas as kasir; cancel approval; logs via `bash logs/capture-adb-logcat.sh`.
2. **`/openspec-verify-change`** then **`/openspec-archive-change`** (specs already normalized per task 7.3; validate is green).
3. **Commit strategy** — user's call; entire feature is uncommitted (~101 files).
4. Consider: stable `@sync-contract/generated/current` alias to kill the repinning class of bugs (user reacted positively, not yet built).
5. Optionally rename the `SHIFT:` log domain to match kas terminology (user-visible copy already done).

**Deferred by design (do NOT start without the user):** absensi (own synced table; PIN gate = clock-in), store slug/subdomains, discounts, per-outlet staff assignments, per-device sync table filtering.

---

## 7. Command reference

```bash
# tests
cd apps/api && bun test
cd apps/pos-app && bun run test            # vitest
# single test isolation (mock-leak checks)
cd apps/api && bun test src/devices/__test__/routes.test.ts -t "sets the initial PIN"

# lint + types
bun x ultracite fix && bun x ultracite check
bunx tsc --noEmit -p tsconfig.json          # in apps/pos-app (covers api via project refs)

# sync contract (from packages/sync-contract)
bun run generate                            # baresync → generated/<date>; REPIN imports after
# local migration (from apps/pos-app)
bunx drizzle-kit generate                   # writes src-tauri/migrations/
# API schema (from apps/api)
bunx drizzle-kit push --force               # dev Turso at 127.0.0.1:8080

# logs
bash logs/capture-adb-logcat.sh             # writes logs/app.log
PID="$(adb shell pidof -s com.sakti_dev.umkmsmart | tr -d '\r')" && adb logcat -v brief --pid="$PID" | grep --line-buffered -iE '\[(JS|RUST)\] \[(AUTH|TEAM|POS|SYNC|SHIFT):'
```

## 8. Handoff rules

- The user wants **actionable evidence over speculation**: when something fails on device, read `logs/app.log` + `logs/api.log` before theorizing, and prefer adding targeted logs + tests.
- The user challenges design assumptions hard and is right often — two amendments this session came from them. Don't invent product tiers; if a scope question appears, ask.
- "dont code yet" means discuss; they'll say "go" when decided. TDD is expected (red-green, watch it fail).
