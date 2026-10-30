# Design

## Context

The sync endpoint accepts only cloud user sessions (`apps/api/src/sync/routes.ts` uses the `authenticated` plugin), and cloud tokens reach devices only through cloud login/registration (`apps/pos-app/src/lib/auth/cloud.ts`, `storage.ts` → Keystore). A PIN-only tablet therefore cannot sync, and any tablet that did cloud-login keeps the owner's full-power token forever. Registers already carry a pairing-code mechanism (`registers/pair`, public route) that we are retiring. Staff rows (`packages/sync-contract/src/*-synced-schema.ts`) carry `name`, `pin` (PBKDF2 `salt:hash`), `role` (`cashier|manager|owner`), `isActive`, and sync bidirectionally; PIN verification already runs locally in JS (`apps/pos-app/src/lib/auth/pin.ts`), which is what makes offline PIN login and on-device hashing possible. See proposal.md for motivation, the specs for behavior.

## Goals / Non-Goals

**Goals:**
- One device credential type (device token) that both tablets and personal phones hold; no device ever retains a cloud session.
- Owner email appears exactly once per tablet (setup), never for staff.
- Team management without the owner ever inventing a PIN for someone else (karyawan set their own; owner/supervisor only vouch on the tablet).
- Role enforcement on the tablet with a supervisor-PIN approval path for cancels.

**Non-Goals:**
- Absensi/attendance (future; its table will key off staff rows created here).
- Store slug/subdomains, discounts, per-outlet staff assignments.
- Per-device sync table filtering (data-surface tightening for personal phones).
- SMS/OTP or email-based staff recovery; owner re-invite is the only recovery path.

## Decisions

**D1 — Server-only `devices` table is the trust anchor.**
New table (API DB only, never synced): `id, merchantId, outletId (notNull), registerId (nullable), staffId (nullable), tokenHash, createdAt, lastSeenAt, revokedAt`. The token itself is a random 32-byte value shown once (`sakti_dev_…`); only its SHA-256 is stored. Register-bound row ⇒ tablet; staff-bound row (`staffId` set) ⇒ personal device.
*Alternative considered:* token columns on `registers` — rejected because personal phones are not registers, and staff-bound devices need no register at all.

**D2 — Auth plugin accepts two credential kinds on sync routes.**
Extend the sync route auth to accept either a cloud session (current behavior, grandfathered devices) or `Authorization: Bearer sakti_dev_…` resolved against `devices`. A device token resolves scope explicitly: register-bound → outlet scope; staff-bound → merchant scope — matching today's `dynamic-sync-scope` semantics (paired device = outlet, owner = merchant), so the scope-switch lifecycle in `session.ts`/`startup.ts` is unchanged for tablets. Device tokens grant sync only — no staff CRUD, no role.
*Alternative:* making sync cloud-only and emailing owners — that is the status quo being fixed.

**D3 — Setup flow = owner exchange.**
After cloud login, the existing merchant → outlet pickers are followed by silent device registration: the app fetches the outlet's registers, reuses the first active one (creating "Register 1" when none exists), and calls `POST /api/devices/register` (cloud session required) with `{outletId, registerId}`. No register screen exists — register assignment is plumbing. On success the app stores the device token in Keystore, writes the outlet context, and calls `AuthStorage.clearToken()` — the owner session never outlives setup. `startup.ts` boot-sync uses whichever credential is present (device token preferred).

**D4 — Invite codes live on the staff row.**
`staff.staffInviteCode` + `staff.staffInviteExpiresAt` (nullable). Generate = write a fresh code (overwriting auto-invalidates the old one, satisfying regeneration semantics); successful join clears both (single-use). Join endpoint `POST /api/devices/join {code}` is public — the code is the credential — and validates expiry + `isActive` before minting a staff-bound device token.
*Alternative:* separate `staff_invites` table with history — rejected for v1; the "only latest code valid" rule is exactly what column-overwrite gives us, and invite history has no consumer yet.

**D5 — Staff schema additions ride the baresync paired-schema workflow.**
`staff` gains D4's invite columns; `pin` stays nullable — team members are created PIN-less and set their own (join, tablet activation), so there is no `mustChangePin` flag and no temporary-PIN state anywhere. `orders` gains `cancelledByStaffId`, `approvedByStaffId` (nullable, soft-ref staff) for cancel attribution. Regenerate `packages/sync-contract` paired schemas following the established dated-snapshot migration flow.
*Amendment (mid-implementation):* the original design carried `username` and `mustChangePin` columns; both were dropped in clean passes — username because login is by invite code + PIN (no username anywhere), mustChangePin because the invite code already carries the join's trust, making an owner-invented bootstrap PIN redundant friction.

**D6 — PIN hashing is client-authoritative for every self-service set.**
Every PIN a person sets themselves — invite-join initial set (server-side hash via the device-bound route, which is an initial-set-only API refusing rows that already have a PIN), tablet activation, forgotten-PIN recovery, voluntary change — is hashed with the existing PBKDF2 helper (SHA-256, 100k, 16-byte salt, `salt:hash` hex), written to the local staff row, and enqueued for sync — offline-safe. Owner-side resets hash server-side via the elevated-session API and store the new PIN as the member's final credential (no forced-change flag; the owner hands it over deliberately). A tampering client can only ever change *its own* staff row's PIN through sync, never other rows.
*Alternative:* keep PIN changes cloud-API-only — breaks offline and the first-shift flow has no network guarantee.

**D7 — Team page uses an in-memory elevated session, never Keystore.**
Opening team management without a cloud session shows the existing cloud-login UI in a modal; the resulting token is held in memory and sent per-request, and is dropped on leaving the page. A crash mid-management simply means logging in again — the tablet never persists an owner token from elevation.
*Alternative:* persisting the elevated token — recreates the exact retained-owner-token problem this change removes.

**D8 — Cancel approval reuses local PIN verification.**
The cancel button appears for cashiers. Tapping it opens an approval sheet: enter a supervisor/owner PIN, verified locally against active synced `manager|owner` rows (same verifier as login, works offline). On success: `status = cancelled`, `cancelledByStaffId` = session staff, `approvedByStaffId` = verifying staff, sync outbox entry; order history renders both names. Managers/owners cancel directly with self-attribution.

**D9 — Every bound device is a kasir (amendment: the phone is not a companion).**
*Original decision (reversed):* personal phones showed only a lightweight profile screen and POS routes required a register-bound device. That tier was invented for scope control and was wrong for the product — a warung karyawan's own phone is their kasir. Final model: a device is a kasir because a person is logged in on it; the store tablet and a personal phone are identical POS surfaces. After invite join the karyawan sets their PIN and lands in the POS logged in (join with an existing PIN routes to the PIN gate — the app always requires the PIN). `POST /api/devices/context` (device token) resolves outlet + register for any device: staff row's outlet, else the merchant's first; register = the outlet's first active, created on demand as "Register 1" — invisible plumbing. Owner/supervisor get a home-page outlet switcher (multi-outlet merchants only, full operation, context-only switch); cashiers stay on their staff row's outlet. Staff-bound tokens still sync at merchant scope — needed precisely because the phone is a full POS now.
*Alternative:* per-device table filtering now — real scope, no consumer until absensi; deferred deliberately.

**D10 — Pairing-code removal is a clean drop.**
Remove `registers/pair` route, pairing UI, and the pairing columns from BOTH the API contract schema and the local synced schema. The local migration runner (baresync plugin) executes plain SQL through bundled SQLite (rusqlite `bundled`, SQLite ≈3.46) which fully supports `DROP COLUMN`, so existing installs are migrated by the same drizzle-generated migration that adds the new columns — no `localOnlyColumns` exception, no dead columns lingering.
*Alternative considered:* keeping local pairing columns as `localOnlyColumns` forever — rejected: permanent contract cruft and a config exception for columns no code ever read locally.

**D11 — Role map lives in one shared constant.**
A single `ROLE_PERMISSIONS` map (route access, cancel policy, menu editing, shift closing, staff/settings gates) consumed by route guards, the cancel dialog, and nav visibility. DB keys stay `cashier|manager|owner`; UI labels render Kasir/Supervisor/Owner. Team page offers only kasir/manager.

**D12 — Tablet activation is the phone-less karyawan path (amendment: temp PINs dropped).**
Team members are created PIN-less. On the tablet account selector they appear "Belum aktif"; tapping one offers activation gated by an owner OR supervisor PIN, verified locally against synced active `manager|owner` rows — the same primitive as order-cancel approval (no selector asking whose PIN: the credential itself identifies the authorizer; owner-first on ties). After the gate, the staff member types their own new PIN (entry + confirmation, on-device hash, outbox sync) and lands in their session — the authorizer never learns it. The same gate serves "Lupa PIN?" recovery. This replaces the original temp-PIN bootstrap: the invite code already carries the join's trust, and an owner-invented bootstrap PIN doubled the shared secrets over the same WhatsApp channel while creating the worst UX of the change (the PIN-sementara form).

## Risks / Trade-offs

- [Invite code leaks via WhatsApp before use] → one-time + 24h expiry + regeneration invalidates; blast radius is one bogus device binding the owner can revoke.
- [Client and server PIN hash formats drift] → one shared contract test asserting the same `salt:hash` vector verifies across `pin.ts` and the API hasher.
- [Personal phones sync merchant data they don't display] → accepted for v1; the tightening (per-device table filter) is designed for but deferred to the absensi change.
- [In-memory elevation lost on crash] → acceptable: re-login is one step and rare.
- [Grandfathered tablets keep owner sessions indefinitely] → sync keeps accepting cloud sessions; settings gains a passive "Perangkat belum diregistrasi ulang" hint pointing owners to re-register.
- [Supervisor can take over a staff account via activation/lupa-PIN] → accepted policy: supervisors are operational authorities (activation, PIN recovery, cancel approval) while staff edits/role changes/deactivation stay owner-only; owner-first matching on shared PINs keeps audit attribution deterministic.
- [PIN-less staff visible but inactive on tablets] → deliberate: the owner sees the member exists but hasn't set a PIN; the activation prompt explains the next step.

## Migration Plan

1. Ship API first: `devices` table, register/join/revoke routes, sync dual-auth, staff/orders schema columns, pairing route removed (old clients' `pair` calls fail — acceptable, replaced same release).
2. Regenerate sync-contract snapshots; local migrations add the staff/orders columns, then drop the departed columns in clean passes (`username`, `mustChangePin`, registers pairing columns) via drizzle-generated SQL — no `localOnlyColumns` exceptions.
3. Ship POS app: setup exchange, team page, join-time PIN set, tablet activation, cancel override, invite join screen.
4. Rollback: API accepts both credential kinds indefinitely, so reverting the app is safe at any time; the API-side removal of `registers/pair` is the only hard cutover.

## Open Questions

- None blocking. (Where the "re-register your device" hint lives in settings can be decided during implementation.)
