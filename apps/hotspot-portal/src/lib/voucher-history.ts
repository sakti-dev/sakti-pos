import type { ChildAccount } from "@repo/voucher-core";

export interface VoucherHistoryEntry {
  tx: string;
  tid: string;
  /** canonical payload + sig — enough to re-open the claim page */
  p: string;
  sig: string;
  accounts: ChildAccount[];
  routerHost: string;
  /** ms epoch when the voucher stops being valid */
  expiresAt: number;
  savedAt: number;
}

const KEY = "umkm-voucher-history";
const CAP = 20;

export const loadVoucherHistory = (): VoucherHistoryEntry[] => {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as VoucherHistoryEntry[]) : [];
  } catch {
    return [];
  }
};

export const saveVoucherHistoryEntry = (entry: VoucherHistoryEntry): void => {
  const entries = loadVoucherHistory().filter(
    (existing) => existing.tx !== entry.tx
  );
  entries.unshift(entry);
  localStorage.setItem(KEY, JSON.stringify(entries.slice(0, CAP)));
};

export const isVoucherExpired = (entry: VoucherHistoryEntry): boolean =>
  Date.now() >= entry.expiresAt;
