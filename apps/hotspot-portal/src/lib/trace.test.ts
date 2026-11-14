import { beforeEach, describe, expect, it, vi } from "vitest";

import { traceClear, traceEntries, traceEvent, traceGaps } from "./trace";

describe("trace", () => {
  beforeEach(() => {
    localStorage.clear();
    traceClear();
  });

  it("stores events oldest-first with timestamps", () => {
    traceEvent("a");
    traceEvent("b", { ms: 5 });
    const entries = traceEntries();
    expect(entries).toHaveLength(2);
    expect(entries[0].name).toBe("a");
    expect(entries[1].name).toBe("b");
    expect(entries[1].ms).toBe(5);
    expect(entries[0].t).toBeLessThanOrEqual(entries[1].t);
  });

  it("caps the stored list at 50 entries", () => {
    for (let i = 0; i < 60; i += 1) {
      traceEvent(`e${i}`);
    }
    const entries = traceEntries();
    expect(entries).toHaveLength(50);
    expect(entries[0].name).toBe("e10");
    expect(entries.at(-1)?.name).toBe("e59");
  });

  it("computes gaps between consecutive entries", () => {
    traceEvent("a");
    traceEvent("b");
    const gaps = traceGaps(traceEntries());
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toBeGreaterThanOrEqual(0);
  });

  it("clears", () => {
    traceEvent("a");
    traceClear();
    expect(traceEntries()).toStrictEqual([]);
  });

  it("never throws on broken storage", () => {
    const spy = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("blocked");
      });
    expect(() => traceEvent("a")).not.toThrow();
    spy.mockRestore();
  });
});
