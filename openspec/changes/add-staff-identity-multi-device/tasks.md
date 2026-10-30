# Tasks

## 1. Schema & Contract Foundation

- [x] 1.1 Add server-only `devices` table to API schema (`merchantId, outletId, registerId?, staffId?, tokenHash, createdAt, lastSeenAt, revokedAt`) and verify the drizzle migration applies cleanly (`bun run` migration against a fresh DB)
- [x] 1.2 Extend sync-contract schemas: `staff` += `username`, `mustChangePin`, `staffInviteCode`, `staffInviteExpiresAt`; `orders` += `cancelledByStaffId`, `approvedByStaffId`; regenerate paired schemas and local migrations (additive), backfilling `username` from `name` (slugified, `-2` on collision); verify `bun test` for sync-contract and that a fresh install + upgraded install both boot
- [x] 1.3 Drop `pairingCode`/`pairingExpiresAt` from the API registers contract schema and regenerate; verify the API package builds (`bun x ultracite check` + tests)
- [x] 1.4 Add a shared PIN-hash contract test: the same PBKDF2 vector produced by the API hasher verifies via `apps/pos-app/src/lib/auth/pin.ts` and vice versa; verify the test fails if either format drifts

## 2. Device Auth API

- [x] 2.1 Implement device model helpers (random token mint, SHA-256 token hash, lookup by hash) with unit tests for mint/hash/lookup round-trip
- [x] 2.2 Implement `POST /api/devices/register` (requires cloud session, verifies merchant membership, mints register-bound token scoped to outlet+register, returns token once) with route tests for success, 403 non-member, 401 unauthenticated
- [x] 2.3 Implement `POST /api/devices/join` (public, body `{code}`): validates existence/expiry/`isActive`, clears the code on use (single-use), mints staff-bound token; route tests for valid join, unknown code 404, expired 410, reused 410, deactivated staff 403
- [x] 2.4 Implement device revocation (owner-authenticated) and invite-code regeneration semantics (new code overwrites old); route tests covering revoke → token rejected and regenerate → old code invalid
- [x] 2.5 Extend sync route auth to accept device tokens (register-bound → outlet scope, staff-bound → merchant scope) alongside cloud sessions, updating `lastSeenAt`; tests: sync succeeds with register-bound token at outlet scope, with staff-bound token at merchant scope, 401 on revoked/unknown token, cloud session still accepted
- [x] 2.6 Update staff routes: username validation (3-20, `[a-z0-9_]`, unique per merchant → 409 "Username sudah dipakai"), role restricted to `cashier|manager`, create stores `mustChangePin = true`, owner PIN reset re-sets temp PIN + `mustChangePin`; extend existing `apps/api/src/staff` route tests for each rule
- [x] 2.7 Remove `POST /api/registers/pair` and stop generating pairing codes in `POST /api/registers/create`; update `apps/api/src/registers/__test__/routes.test.ts` accordingly and verify the suite passes

## 3. POS App: Device Credentials & Setup

- [x] 3.1 Add device-token secure storage (Rust invoke commands `save_device_token`/`get_device_token`/`clear_device_token` mirroring `storage.ts` patterns with in-memory cache); verify load/save/clear via a scoped `bun test` on `storage.ts` and a manual invoke check
- [x] 3.2 Rework the setup flow: register picker after outlet picker, final "Daftarkan perangkat ini" step calling the register endpoint, then store device token + outlet context and `AuthStorage.clearToken()`; add `[AUTH:DEVICE_REGISTER]` logging and update `openspec/APP-LOGGING-DOCS.md`; verify on device that after setup no cloud token remains (Keystore probe/log) and sync succeeds
- [x] 3.3 Point `startup.ts`/sync client at the device token (prefer device token, fall back to cloud session) keeping the existing scope lifecycle; verify `syncNow()` works on a device-token-only tablet via `logs/capture-adb-logcat.sh` (add `[SYNC]` path to `LOG_FILTER`)
- [x] 3.4 Add the invite-join screen (code entry → staff-bound device, staff/merchant context stored) and a minimal profile screen for staff-bound devices; gate POS routes to register-bound devices; add `[AUTH:DEVICE_JOIN]` logging + docs entry; verify joining from a second device and that POS routes are unreachable there
- [x] 3.5 Remove pairing UI and `pairing.ts`; verify a device upgraded from the previous build still syncs on its retained cloud session (grandfathered path)

## 4. Team Page (Owner-Only)

- [x] 4.1 Implement owner elevation: team page without a cloud session opens the cloud-login modal, keeps the token in memory only (per-request auth header), drops it on exit; verify no token lands in Keystore during/after elevation (Keystore probe + logs)
- [x] 4.2 Build the "Tambah Karyawan" form (nama, username with live format validation, role Kasir/Supervisor only, temporary PIN) wired to the create API; verify duplicate username shows "Username sudah dipakai" and the created row appears on the tablet login list after sync
- [x] 4.3 Add invite-code generation/regeneration UI (shows code + expiry, device-bound indicator per staff) and device revoke action, with `[TEAM:INVITE]` logging + docs entry; verify regenerating invalidates the displayed-old code (second device join fails) and revocation kills a bound device's sync
- [x] 4.4 Implement edit / PIN reset / deactivate flows; verify a PIN reset forces the new-PIN screen on the staff's next login and deactivation removes them from the login list after sync
- [x] 4.5 Introduce the shared `ROLE_PERMISSIONS` map and apply it to route guards and nav (team/settings owner-only; cashier → `/pos`; supervisor sees reports/menu, not team); verify each role's reachable routes manually and via guard tests

## 5. PIN Login Changes

- [x] 5.1 Implement the forced new-PIN screen for `mustChangePin` rows (entry + confirm, on-device PBKDF2 hash, local row update + outbox push, then session); add `[AUTH:PIN_CHANGE]` logging + docs entry; verify first login offline on a tablet with airplane mode
- [x] 5.2 Show the username under the display name in the login staff list (inactive rows excluded); verify two same-named staff are distinguishable and sync still populates the list

## 6. Order Cancel Override

- [x] 6.1 Build the cancel approval sheet (supervisor/owner PIN verified locally against active `manager|owner` rows) writing `cancelledByStaffId` + `approvedByStaffId` and the outbox entry, with `[POS:ORDER_CANCEL]` logging + docs entry; verify kasir-cancel online and offline
- [x] 6.2 Let manager/owner cancel directly with self-attribution and render "Dibatalkan oleh … / Disetujui oleh …" in order history; verify attribution after a sync cycle
- [x] 6.3 Verify wrong PIN, non-manager PIN, and dialog dismissal leave the order `completed` with nothing enqueued (extend order-history/cancel tests)

## 7. Integration & Handoff

- [x] 7.4 Join flow PIN setup: karyawan sets their own PIN at device join (server own-PIN route accepts staff-bound device tokens only; join response carries mustChangePin; join page gains set/confirm PIN step) — verified by devices route tests + bun test

- [x] 7.1 Update `logs/capture-adb-logcat.sh` `LOG_FILTER` to cover every new prefix from this change (`AUTH:DEVICE_REGISTER`, `AUTH:DEVICE_JOIN`, `AUTH:PIN_CHANGE`, `TEAM:INVITE`, `POS:ORDER_CANCEL`) and confirm a filtered capture shows them during the flows above
- [ ] 7.2 End-to-end pass on device: owner setup-exchange → add karyawan (no PIN field) → invite → join on phone → set own PIN → tablet activation of a phone-less karyawan (owner/supervisor PIN → kasir sets own PIN) → kasir cancel with supervisor approval, using the logcat capture as evidence; record edge cases (expired code, revoked device, wrong authorizer PIN, join with owner-reset PIN) in the change's verification notes
- [x] 7.3 Before archiving, normalize the main specs to the current parser's format so this change's MODIFIED/REMOVED deltas can apply: rewrite legacy `### Rn: <name>` headers to `### Requirement: Rn: <name>` inside `## Requirements` of `openspec/specs/auth/spec.md`, `openspec/specs/orders/spec.md`, and `openspec/specs/merchants-outlets/spec.md`, and move the misplaced "Per-Outlet Tax Configuration" requirement back inside the `## Requirements` section of merchants-outlets; verify with `openspec show auth --type spec --json --no-scenarios` (16 requirements), same for `orders` (10) and `merchants-outlets` (18), and that `openspec validate add-staff-identity-multi-device` no longer reports archive-refusal INFOs

## 8. Amendment: Temp-PIN Removal & Tablet Activation (design D12)

- [x] 8.1 Drop `mustChangePin` from both synced schemas + regenerate contract (`generated/2026-10-09`), repin lib.rs, generate local migration `0006`, push API Turso schema; `staff.pin` stays nullable (team members created PIN-less)
- [x] 8.2 API: staff create accepts no PIN (team flow; optional pin reserved for the onboarding owner's own final PIN), `Staff` model carries `hasPin`, `update-pin` stores a final PIN (no flag); devices join returns `hasPin`, `update-own-pin` becomes initial-set-only ({newPin}, 409 when a PIN already exists, no currentPin) — staff + devices route tests (28 in the two files)
- [x] 8.3 POS app: join page drops the PIN-sementara field (kode → PIN baru + konfirmasi → profil; skips PIN step when the row already has a PIN), `changeOwnPinLocal` → `setStaffPinLocal`, `login()` loses the forced-change gate, `getActiveStaff`/`PinUser` carry `hasPin`; join page + pin-auth hook tests
- [x] 8.4 Tablet activation flow: "Belum aktif" account card on the PIN pad → owner/supervisor PIN gate (local `verifySupervisorPin`, owner-first determinism via verify order) → staff member sets their own PIN → session; same gate serves "Lupa PIN?"; account selector greys PIN-less rows; logs `AUTH:STAFF_AUTHORIZATION_GRANTED` / `AUTH:STAFF_AUTHORIZATION_FAILED`
- [x] 8.5 Team UI: add-member form is nama + role only (registered card shares invite code, no credentials), roster + member-detail show "Belum aktif" instead of "PIN sementara"; onboarding owner staff creation sends its own final PIN without flags
- [x] 8.6 Update proposal/design (D5, D6, D12)/spec deltas (team activation requirement, auth R8/R15/R16, device-auth join + own-PIN) for the amendment; verify full suites (API 109, pos-app 213), tsc, ultracite

## 9. Amendment: Any Bound Device Is a Kasir (design D9 reversal)

- [x] 9.1 API `POST /api/devices/context` (device token): resolves outlet — explicit switcher target (403 cross-merchant) → staff row's outlet → merchant's first active — with the outlet's first active register auto-bound, created on demand as "Register 1"; 6 route tests
- [x] 9.2 Router gate: drop the joined-phone → /auth/join profile trap; joined phones follow the same paired → PIN gate → POS path as tablets; only an unfinished PIN setup (needsPin) still routes to the join flow
- [x] 9.3 Join flow completion: PIN-less join → set PIN → auto-login (`loginWithCloudStaff` cloud fallback) → straight into the kasir screen; join with an existing PIN routes to the PIN gate (the app always requires the PIN); profile dead-end screen retired to needsPin recovery only
- [x] 9.4 Startup context repair: `ensureStartup` resolves a missing outlet context via the device context endpoint (fresh joins, cleared storage) — `AUTH:OUTLET_CONTEXT_APPLIED` / `AUTH:OUTLET_CONTEXT_APPLY_FAILED`
- [x] 9.5 Outlet switcher on the home plaque: owner/supervisor only, hidden for single-outlet merchants and cashiers; switching rebinds context (`switchOutletContext` → `AUTH:OUTLET_SWITCHED`), runs the new outlet's blocking handshake, invalidates outlet-scoped queries
- [x] 9.6 Kas lifecycle copy + permission: "Buka Shift"/"Tutup Shift" → "Mulai Jualan"/"Tutup Kas" across home + cash-register screens; `canCloseOthersShift` → `canCloseKas` (anyone on duty closes; selisih is the accountability)
- [x] 9.7 Update proposal scope, design D9 (reversal documented in place), merchants-outlets deltas (Device Outlet Context + Multi-Outlet Switching), device-auth join outcomes; verify full suites (API 115, pos-app 219), tsc, ultracite, openspec validate
