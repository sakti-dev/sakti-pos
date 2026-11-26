# Business Profile Wiring Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Wire Pengaturan → Profil Bisnis to real, synced merchant data (`phone`, `email`), with the email backfilled from the registered owner's account for existing merchants.

**Architecture:** Two new nullable columns on `merchants` (sync-contract change → generate → SQL migration → deploy). The API seeds `email` from the registering user at merchant creation; a deploy-time migration backfills existing merchants from the first joined owner. The settings form edits the merchant row (local write + sync outbox). Website/address are deliberately NOT fields here — address belongs to outlets/branches (first branch = pusat).

**Tech Stack:** Drizzle/SQLite via `packages/sync-contract`, baresync generate pipeline, Elysia API routes, SolidJS settings page, vitest.

**Decisions locked with the owner:**
- No `address` and no `website` on merchants (address is a per-cabang outlet field; website dropped from the form).
- Backfill source: the OWNER's account email (`user_merchants` role=owner) — in practice there is only one owner per merchant; managers never supply it.
- Merchants without any owner row: email stays NULL.
- `phone` backfills to NULL everywhere (no source at signup); filled manually from the form later.

**Trace facts (verified 2026-11-25):**
- Merchant creation: onboarding Step 1 → `createMerchant(name)` → `POST /api/v1/merchants/create` (`apps/api/src/merchants/routes.ts`) inserts `merchants` with ONLY `name` + creates `userMerchants` (role owner, `session.userId`).
- The `users` table (server-side) holds the account email for BOTH signup paths (email-password and Google auth) — `auth/routes.ts:186`.
- `getOutletReceiptHeader()` in `db/outlets.ts` is the model for reading synced profile data.

---

### Task 1: Add `phone` + `email` columns to merchants (sync contract)

**Files:**
- Modify: `packages/sync-contract/src/api-synced-schema.ts` (merchants table, after `name`)
- Modify: `packages/sync-contract/src/local-synced-schema.ts` (same)

**Step 1:** Add to both tables:

```ts
email: text("email"),
phone: text("phone"),
```

**Step 2:** `bun run generate:sync` — this time a SQL migration IS generated (ALTER TABLE merchants ADD COLUMN). Inspect it; fix `statement-breakpoint` plurals with sed (baresync needs singular).

**Step 3:** Bump every `generated/2026-11-24` pointer to the new date (pos-app `lib.rs`, api `service.ts`/`startup/routes.ts`/`sync/__test__/registry.test.ts`, all `apps/ai/src/tools/*`), delete the old generated dir. Verify `grep -rn 2026-11-24 apps packages` is clean.

**Step 4:** API sync validator (`apps/api/src/sync/service.ts` merchants `buildRow`): add `email: optionalString(row.email), phone: optionalString(row.phone);`

**Step 5:** API sync tests PASS. Commit: `feat(sync-contract): merchants gains phone + email`.

### Task 2: Seed email at merchant creation (API)

**Files:**
- Modify: `apps/api/src/merchants/routes.ts` (`/create` handler)

**Step 1:** In the transaction, before/at the insert: look up the session user's email (`db.select({ email: users.email }).from(users).where(eq(users.id, session.userId))`), then include `email: ownerEmail` in the merchants insert values.

**Step 2:** Test (api route test): creating a merchant for a user with email `x@y.id` persists `email = "x@y.id"`. Commit: `feat(api): seed merchant email from the registering user`.

### Task 3: Backfill migration for existing merchants (remote DB, deploy-time)

**Files:**
- The remote migration path used by `packages/deploy/deploy.ts` step 2 ("business DB migrations") — follow the existing tracked-migration convention.

**Step 1:** Migration SQL (run AFTER the ALTERs from Task 1 land on remote):

```sql
UPDATE merchants
SET email = (
  SELECT u.email
  FROM user_merchants um
  JOIN users u ON u.id = um.user_id
  WHERE um.merchant_id = merchants.id AND um.role = 'owner'
  ORDER BY um.joined_at ASC
  LIMIT 1
)
WHERE email IS NULL;
```

Merchants with no owner row keep NULL (owner decision). `phone` is NOT backfilled.

**Step 2:** Verify on staging/prod data shape before deploy: `SELECT id, name, email FROM merchants;` — every merchant with an owner gets the first-owner email. Deploy happens with the regular `bun run deploy` (user runs it).

### Task 4: pos-app read/write helpers

**Files:**
- Create: `apps/pos-app/src/db/merchants.ts` (or extend an existing merchants db module)

**Step 1:** `getMerchantProfile(): Promise<{ name: string; phone: string | null; email: string | null } | null>` — read `TABLE.merchants` by `currentMerchantId()`.

**Step 2:** `saveMerchantProfile(patch: { name?: string; phone?: string | null; email?: string | null })` — update + `isSynced: false` + `getSyncClient().enqueueChange(tx, { operation: "update", ... })` (same outbox pattern as orders).

**Step 3:** Tests with the drizzle mock pattern. Commit: `feat(pos-app): merchant profile read/write`.

### Task 5: Wire SectionBusiness

**Files:**
- Modify: `apps/pos-app/src/pages/setting/components/section-business.tsx`
- Modify: `apps/pos-app/src/pages/setting/components/primitives.tsx` if FormTextarea needs an `onInput` prop (it currently has none — copy FormInput's typed signature)

**Step 1:** Hydrate from `getMerchantProfile()` on mount (createResource); fields: Nama Bisnis = `name`, Telepon = `phone`, Email = `email` (prefilled — for old merchants this is the backfilled owner email), drop Website, drop Alamat.

**Step 2:** Simpan → `saveMerchantProfile` → toast + refetch. Batal → re-hydrate. Loading + not-found states.

**Step 3:** Test: hydrate renders merchant values; Simpan calls `saveMerchantProfile` with edited fields. Commit: `feat(pos-app): wire Profil Bisnis to merchant data`.

### Task 6: Deploy order + verification

- USER runs `bun run deploy` (migrations incl. backfill) BEFORE installing the new APK — pushes with phone/email from an old contract are rejected.
- Verify: `SELECT id, name, email, phone FROM merchants;` on remote — email backfilled for owned merchants.
- Manual: Settings → Profil Bisnis shows the registered email prefilled; edit + save + sync; struk printing unaffected.

## Verification Guide

- API test: merchant create seeds email.
- pos-app tests: profile save/hydrate; form shows prefilled email.
- Device: onboarding a NEW account → Profil Bisnis shows that account's email; EXISTING merchant → email appears after sync post-deploy (backfilled).
