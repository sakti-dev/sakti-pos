import { beforeEach, describe, expect, it } from "vitest";

import {
  isVoucherExpired,
  loadVoucherHistory,
  saveVoucherHistoryEntry,
} from "./voucher-history";

const entry = (tx: string, expiresAt = Date.now() + 60_000) => ({
  accounts: [
    { duration: 180, password: "abcd1234", username: `u${tx.slice(0, 6)}` },
  ],
  expiresAt,
  p: `p-${tx}`,
  routerHost: "192.168.1.1",
  savedAt: Date.now(),
  sig: `sig-${tx}`,
  tid: "warmindo-titik-temu",
  tx,
});

describe("voucher-history", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("returns empty when nothing is stored", () => {
    expect(loadVoucherHistory()).toStrictEqual([]);
  });

  it("saves and loads an entry", () => {
    saveVoucherHistoryEntry(entry("TX-1"));
    expect(loadVoucherHistory().map((e) => e.tx)).toStrictEqual(["TX-1"]);
  });

  it("upserts by tx instead of duplicating", () => {
    saveVoucherHistoryEntry(entry("TX-1"));
    saveVoucherHistoryEntry(entry("TX-1"));
    expect(loadVoucherHistory()).toHaveLength(1);
  });

  it("newest entry sorts first, capped at 20", () => {
    for (let i = 0; i < 25; i += 1) {
      saveVoucherHistoryEntry(entry(`TX-${i}`));
    }
    const history = loadVoucherHistory();
    expect(history).toHaveLength(20);
    expect(history[0]?.tx).toBe("TX-24");
  });

  it("flags expired vouchers", () => {
    expect(isVoucherExpired(entry("TX-OLD", Date.now() - 1000))).toBeTruthy();
    expect(isVoucherExpired(entry("TX-NEW"))).toBeFalsy();
  });
});
