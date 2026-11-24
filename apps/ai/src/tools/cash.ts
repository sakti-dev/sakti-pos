import {
  cashShifts,
  wallets,
  walletTransactions,
} from "@sync-contract/generated/2026-11-24/api-synced-schema";
import { and, between, desc, inArray, isNull } from "drizzle-orm";
import type { AiDb, Period, ToolContext } from "./context";
import { scopedOutletIds } from "./scope";

export interface ShiftCashRecord {
  actualCash: number | null;
  closedAt: string | null;
  difference: number | null;
  expectedCash: number | null;
  initialFloat: number;
  openedAt: string;
  shiftId: string;
  status: string;
}

/**
 * shift_cash_history tool (task 4.5a): cash shifts in the period by the
 * shift's outlet scope. Soft-deleted shifts are excluded.
 */
export async function shiftCashHistory(
  db: AiDb,
  ctx: ToolContext,
  period: Period
): Promise<ShiftCashRecord[]> {
  const outletIds = await scopedOutletIds(db, ctx);
  if (outletIds.length === 0) {
    return [];
  }
  const rows = await db
    .select({
      shiftId: cashShifts.id,
      status: cashShifts.status,
      openedAt: cashShifts.openedAt,
      closedAt: cashShifts.closedAt,
      initialFloat: cashShifts.initialFloatMinorUnits,
      expectedCash: cashShifts.expectedCashMinorUnits,
      actualCash: cashShifts.actualCashMinorUnits,
      difference: cashShifts.differenceMinorUnits,
    })
    .from(cashShifts)
    .where(
      and(
        inArray(cashShifts.outletId, outletIds),
        isNull(cashShifts.deletedAt),
        between(cashShifts.openedAt, period.from, period.to)
      )
    )
    .orderBy(desc(cashShifts.openedAt));
  return rows;
}

export interface WalletBalance {
  currentBalance: number;
  lastTransactionAt: string | null;
  name: string;
  type: string;
  walletId: string;
}

/**
 * wallet_balances tool (task 4.5b): live wallets with their current
 * balance plus the latest transaction timestamp. Soft-deleted wallets
 * are excluded; the latest-transaction lookup is one query over the
 * scoped outlets' transactions, reduced in JS (wallet counts are small).
 */
export async function walletBalances(
  db: AiDb,
  ctx: ToolContext
): Promise<WalletBalance[]> {
  const outletIds = await scopedOutletIds(db, ctx);
  if (outletIds.length === 0) {
    return [];
  }
  const walletRows = await db
    .select({
      walletId: wallets.id,
      name: wallets.name,
      type: wallets.type,
      currentBalance: wallets.currentBalanceMinorUnits,
    })
    .from(wallets)
    .where(
      and(inArray(wallets.outletId, outletIds), isNull(wallets.deletedAt))
    );
  if (walletRows.length === 0) {
    return [];
  }
  const txRows = await db
    .select({
      walletId: walletTransactions.walletId,
      createdAt: walletTransactions.createdAt,
    })
    .from(walletTransactions)
    .where(
      and(
        inArray(walletTransactions.outletId, outletIds),
        isNull(walletTransactions.deletedAt),
        inArray(
          walletTransactions.walletId,
          walletRows.map((w) => w.walletId)
        )
      )
    )
    .orderBy(desc(walletTransactions.createdAt));
  const latest = new Map<string, string>();
  for (const tx of txRows) {
    if (!latest.has(tx.walletId)) {
      latest.set(tx.walletId, tx.createdAt);
    }
  }
  return walletRows.map((w) => ({
    ...w,
    lastTransactionAt: latest.get(w.walletId) ?? null,
  }));
}
