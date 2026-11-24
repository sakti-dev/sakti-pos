# Order Fulfillment Status ("preparing" → completed) Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** In the pay-first flow, every committed order starts as `preparing` (paid, not yet made); the transactions page shows which orders are still unmade and offers a "Selesaikan" action that marks them handed to the customer.

**Architecture:** Extend the synced `orders.status` enum (`["completed","cancelled"]` → `["preparing","completed","cancelled"]`) in the sync contract, run the established generate-sync migration triad (generated dir + pointers + sed), flip the commit insert to `preparing`, add a `fulfillOrder` DB action, and surface badge/filter/action on the transactions page. Revenue reports count PAID orders (`preparing` + `completed`) because money is received at commit — fulfillment is a kitchen state, not a payment state.

**Tech Stack:** Drizzle/SQLite via `packages/sync-contract`, baresync contract pipeline, SolidJS + createSolidQuery pages, vitest.

**Decisions locked with the owner:**
- Pay-first mode: EVERY new order commits as `preparing` (no per-order choice).
- Receipt/struk flow unchanged — status tracks fulfillment only.
- Old orders keep `completed` — backward compatible.
- Fulfillment is synced (orders is a synced table), so marking done on one device is visible everywhere.

---

### Task 1: Extend the status enum in the sync contract

**Files:**
- Modify: `packages/sync-contract/src/api-synced-schema.ts:337`

**Step 1: Change the enum**

```ts
status: text("status", {
  enum: ["preparing", "completed", "cancelled"],
}).notNull(),
```

**Step 2: Regenerate the contract**

```bash
cd /home/eekrain/CODE/sakti-pos && bun run generate:sync
```

Expected: a new `packages/sync-contract/generated/<date>/` dir. SQLite enums are TS-level only (TEXT column unchanged) — inspect the generated `*.sql`: expect NO orders-related ALTER (a no-op or empty migration is CORRECT; do not hand-write one).

**Step 3: Fix the breakpoint marker + update ALL pointers**

Drizzle writes PLURAL `--> statement-breakpoint`s; baresync splits on SINGULAR. Sed the new generated dir, then update every pointer from `2026-11-07` to the new date in:
- `apps/pos-app/src-tauri/src/lib.rs` (`sync-contract.json` path)
- `apps/api/src/sync/service.ts` (generated schema import)
- `apps/api/src/sync/routes.ts` + `apps/api/src/sync/registry.test.ts` (check for date references)
- any `apps/ai` tool importing the generated schema (grep `generated/2026-11-07` repo-wide)

Then DELETE the old `generated/2026-11-07/` dir (no legacy paths).

**Step 4: Verify**

```bash
grep -rn "2026-11-07" --include="*.ts" --include="*.rs" apps packages | grep -v node_modules
cd apps/api && bunx vitest run src/sync/registry.test.ts
```

Expected: no stale pointers; registry test PASS. Commit: `feat(sync-contract): orders.status gains preparing`.

### Task 2: Commit orders as `preparing`

**Files:**
- Modify: `apps/pos-app/src/db/orders.ts:79` (`status: "completed"` → `status: "preparing"`)
- Test: `apps/pos-app/src/db/__test__/orders.test.ts`

**Step 1: Write/adjust the failing test** — the commit test asserts the inserted row; expect `status: "preparing"` now.

**Step 2:** `bunx vitest run src/db/__test__/orders.test.ts` → FAIL.

**Step 3:** Flip the insert value at `db/orders.ts:79`.

**Step 4:** Re-run → PASS. Also run `src/lib/sales` tests (sale-session) — commit callers may assert status.

**Step 5:** Commit: `feat(pos-app): committed orders start as preparing`.

### Task 3: Cancel must accept `preparing` orders

**Files:**
- Modify: `apps/pos-app/src/db/orders.ts:247` (`eq(TABLE.orders.status, "completed")` in `cancelOrder`'s where-clause)

**Step 1:** Test first in `src/db/__test__/order-cancel.test.ts`: cancelling a `preparing` order succeeds.

**Step 2:** Change the constraint to `inArray(TABLE.orders.status, ["preparing", "completed"])` (import `inArray` from drizzle-orm if missing).

**Step 3:** Run both order test files → PASS. Commit: `fix(pos-app): cancellable preparing orders`.

### Task 4: Revenue counts paid orders regardless of fulfillment

**Files:**
- Modify: `apps/pos-app/src/lib/reports/laporan.ts:73` + `:111` (status filter)
- Modify: `apps/pos-app/src/db/orders.ts:418` (`getTodayOrderStats` filter)

**Step 1:** Test: a `preparing` order appears in today's stats/laporan totals.

**Step 2:** Replace `eq(TABLE.orders.status, "completed")` with `inArray(TABLE.orders.status, ["preparing", "completed"])` in all three spots (payment was taken at commit; cancelling still excludes).

**Step 3:** Run `src/lib/reports` + `src/db` tests → PASS. Commit: `fix(pos-app): revenue counts preparing orders`.

### Task 5: `fulfillOrder` action

**Files:**
- Modify: `apps/pos-app/src/db/orders.ts` (new export next to `cancelOrder`)
- Test: `apps/pos-app/src/db/__test__/orders.test.ts`

**Step 1: Failing test** — `fulfillOrder({ orderId, fulfilledByStaffId })` transitions a `preparing` row to `completed` + enqueues a baresync update; throws on unknown/already-completed rows.

**Step 2:** Implement mirroring `cancelOrder`'s shape:

```ts
export async function fulfillOrder(input: {
  readonly orderId: string;
  readonly fulfilledByStaffId: string;
}): Promise<void> {
  const now = dayjs().toISOString();
  await getSyncClient().writeTransaction(db, async (tx) => {
    const updated = await tx
      .update(TABLE.orders)
      .set({
        status: "completed",
        approvedByStaffId: input.fulfilledByStaffId,
        isSynced: false,
        updatedAt: now,
      })
      .where(
        and(
          eq(TABLE.orders.id, input.orderId),
          eq(TABLE.orders.status, "preparing")
        )
      )
      .returning({ id: TABLE.orders.id });
    const row = updated[0];
    if (!row) {
      throw new Error("Order not found or already fulfilled");
    }
    await getSyncClient().enqueueChange(tx, {
      operation: "update",
      rowId: row.id,
      table: TABLE.orders,
    });
  });
}
```

(Reuse whatever `enqueueChange` payload shape `cancelOrder` uses — copy it verbatim.)

**Step 3:** Tests PASS. Commit: `feat(pos-app): fulfillOrder action`.

### Task 6: Transactions page — badge, filter, Selesaikan action

**Files:**
- Modify: `apps/pos-app/src/pages/transactions/index.tsx`
- Test: `apps/pos-app/src/pages/transactions/__test__/` (create if missing)

**Step 1:** Filter chips above the list: `Semua | Belum dibuat | Selesai | Dibatalkan` (local signal, default Semua).

**Step 2:** Row badge: `entry.order.status === "preparing"` → amber chip "Belum dibuat" (WCAG: `bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200` — the cooking-timer pairing).

**Step 3:** Action button "Selesaikan" on `preparing` rows (permission-gate like cancel via `ROLE_PERMISSIONS`, staff id from `me.id`) → `fulfillOrder` → `[ORDER:FULFILLED]` log via `createLogger({ domain: "POS", module: "transactions" })` → toast `${orderNumber} selesai` → `refetch()`.

**Step 4:** Tests: preparing rows show badge + action; fulfilling calls `fulfillOrder` and refreshes; filters filter. Commit: `feat(pos-app): transactions page fulfillment status`.

### Task 7: Docs + deploy

**Step 1:** `openspec/DOCUMENTED-LOG-PREFIX.md` — add `[JS] [POS:ORDER_FULFILLED]` row.
**Step 2:** `openspec/APP-LOGGING-DOCS.md` if it enumerates the same prefixes.
**Step 3:** Build APK (`scripts/build-apk --install`) for on-device verification.
**Step 4:** USER deploys workers (`bun run deploy` in `packages/deploy`) — the contract migration must land BEFORE the new APK commits `preparing` rows, or sync push will reject unknown status. Sequence: deploy first, then install APK.

---

## Verification Guide

- Manual: new transaction (cash) → transactions page shows "Belum dibuat" badge → Selesaikan → badge gone, filter "Selesai" contains it. Cancel a preparing order (supervisor PIN flow unchanged).
- Logs: `adb logcat --pid=$(adb shell pidof -s com.sakti_dev.umkmsmart | tr -d '\r') | grep -iE '\[JS\] \[(POS|ORDER):'`
- DB: `sqlite` on device via `bun run local-db-studio` — orders.status values.
- Edge: offline commit → preparing row syncs later; fulfilling offline queues the update (isSynced false) — verify sync after reconnect.
