# Proposal

## Why

Owner credentials are still the gate for every device and every staff change: the sync endpoint only accepts cloud user sessions, so each new tablet needs the owner's email login before it can sync — and then keeps the owner's full-power token in Keystore indefinitely. Staff onboarding forces the owner to invent a kasir PIN that stays shared forever, and role enforcement on the tablet is thin (order cancel is simply hidden from cashiers). Multi-device and future team features (absensi) need a proper identity layer first.

## What Changes

- **Device tokens (new credential):** a per-device token scoped to the merchant, accepted by the sync endpoint. Devices never retain cloud user sessions.
- **Tablet setup via owner exchange:** owner logs in once (email/password or Google), picks merchant → outlet, the device binds to the outlet's register automatically, and the setup call exchanges the owner session for a device token. Owner session is cleared from the device immediately after.
- **Invite codes for worker devices:** owner generates a one-time, expiring code per staff member; the worker enters it on their own device and the minted device token is bound to their staff row. Re-invite revokes the old binding (recovery path).
- **Any bound device is a kasir:** a personal phone joined via invite code is a full POS — the karyawan sets their PIN and lands in the kasir screen logged in; the store tablet and a personal phone are the same surface. Outlet + register context resolves from the device token (staff row's outlet, register auto-bound as invisible plumbing).
- **Outlet switcher (owner/supervisor):** on multi-outlet merchants, owner and supervisor sessions can switch the device's working outlet from the home page — full operation, the switch only changes context. Cashiers stay on their staff row's outlet.
- **Team page (owner-only):** "Tambah Karyawan" with nama + role (kasir/supervisor) — the owner never invents a PIN for someone else. Owner-role staff cannot be created from the team page.
- **Karyawan set their own PIN:** new team members start PIN-less (`belum aktif`); they set their own PIN at invite-code join on their phone, or on the store tablet after an owner/supervisor PIN vouches for them (the phone-less karyawan path — the authorizer never learns the PIN). The same tablet gate covers forgotten-PIN recovery.
- **Role enforcement on the tablet:** kasir keeps orders/payments/own shift; supervisor adds reports, cancel, closing others' shifts, menu edits; staff management and settings stay owner-only. Order cancel changes from hidden-for-kasir to a supervisor/owner-PIN override, with approval attribution recorded.
- **BREAKING — pairing codes removed:** `POST /api/registers/pair` and the pairing-code UI are replaced by the owner-exchange setup. Existing devices that already hold cloud sessions keep syncing (grandfathered) until re-registered.

Out of scope (deferred by design): absensi/attendance (its table will key off staff rows created here; the PIN gate is already the clock-in moment), store slug/subdomains, discounts, per-outlet staff assignments, per-device sync table filtering.

## Capabilities

### New Capabilities

- `device-auth`: device tokens as the only credential a device holds — minting paths (owner exchange at tablet setup; staff invite-code join), sync-endpoint acceptance, scoping rules, revocation, and device registration semantics.
- `team`: owner-only team management — the "Tambah Karyawan" flow (nama, role; no owner-invented PINs), tablet activation for PIN-less staff, invite-code generation/revocation lifecycle, and staff edit/deactivate on the team page.

### Modified Capabilities

- `auth`: staff PINs are always set by their owner (join, tablet activation, or self-service) or deliberately reset by the owner as a final credential; tablet PIN login gains the activation gate; staff PIN change no longer requires a cloud session. The pairing-code requirement is replaced by owner-login device registration.
- `orders`: order cancel is no longer hidden from cashiers — it becomes an approval-gated action (supervisor/owner PIN) and records who cancelled and who approved.
- `merchants-outlets`: register creation stops generating pairing codes; the pairing requirement is removed in favor of `device-auth` registration. Adds device outlet-context resolution (register auto-bind) and the multi-outlet switcher for owner/supervisor sessions.

## Impact

- **apps/api:** sync route auth (accept device tokens), new device registration + invite-code routes, staff routes (optional owner-onboarding PIN, `hasPin` in responses), devices join/own-PIN routes, registers cleanup (pairing columns/endpoints removed).
- **packages/sync-contract:** staff `pin` nullable (no `mustChangePin` — temp PINs dropped entirely); new server-side `devices` table (server-only, not synced); regenerated paired schemas.
- **apps/pos-app:** setup flow (owner exchange), auth lib (`device.ts`, rework of `pairing.ts`), team page UI (`section-teams.tsx`, member detail `member-detail.tsx`), PIN login (tablet activation + lupa-PIN gate), order cancel override dialog, session/RBAC guards.
- **Docs/logging:** new `[AUTH:...]`/`[TEAM:...]` log prefixes in `openspec/APP-LOGGING-DOCS.md` and `logs/capture-adb-logcat.sh`.
