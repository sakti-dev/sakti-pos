import { beforeEach, describe, expect, test } from "vitest";
import type { CachedTurn } from "../cache";
import { appendCachedTurn, loadCachedThread, MAX_CACHED_TURNS } from "../cache";

const turn = (question: string, answer: string): CachedTurn => ({
  question,
  parts: [{ type: "text", isStreaming: false, text: answer }],
  status: "done",
});

beforeEach(() => {
  localStorage.clear();
});

describe("ai answer cache", () => {
  test("round-trips turns through localStorage under the ai: namespace", () => {
    appendCachedTurn("t1", turn("omzet hari ini?", "Rp2.350"));
    expect(loadCachedThread("t1")).toEqual([
      turn("omzet hari ini?", "Rp2.350"),
    ]);
    // Namespace check: the raw key starts with ai:
    expect(Object.keys(localStorage).some((k) => k.startsWith("ai:"))).toBe(
      true
    );
  });

  test("caps the cached history to the last MAX_CACHED_TURNS turns", () => {
    for (let i = 0; i < MAX_CACHED_TURNS + 5; i++) {
      appendCachedTurn("t1", turn(`q${i}`, `a${i}`));
    }
    const cached = loadCachedThread("t1");
    expect(cached).toHaveLength(MAX_CACHED_TURNS);
    expect(cached[0]?.question).toBe("q5");
    expect(cached.at(-1)?.question).toBe(`q${MAX_CACHED_TURNS + 4}`);
  });

  test("keeps threads isolated", () => {
    appendCachedTurn("t1", turn("t1", "one"));
    appendCachedTurn("t2", turn("other", "thread"));
    expect(loadCachedThread("t1")).toHaveLength(1);
    expect(loadCachedThread("t2")).toHaveLength(1);
  });

  test("survives corrupted JSON — returns empty instead of throwing", () => {
    localStorage.setItem("ai:thread/bad", "{not json");
    expect(loadCachedThread("bad")).toEqual([]);
  });

  test("a streaming/errored turn is not cached", () => {
    appendCachedTurn("t1", { question: "q", parts: [], status: "streaming" });
    appendCachedTurn("t1", {
      question: "q2",
      parts: [],
      status: "error",
      error: "boom",
    });
    expect(loadCachedThread("t1")).toEqual([]);
  });
});

describe("stale-shape cache (older build)", () => {
  test("old kind-based parts are dropped, key removed, empty returned", () => {
    localStorage.setItem(
      "ai:thread/t",
      JSON.stringify([
        {
          question: "omzet?",
          parts: [{ kind: "text", text: "jawaban versi lama" }],
          status: "done",
        },
      ])
    );
    expect(loadCachedThread("t")).toEqual([]);
    expect(localStorage.getItem("ai:thread/t")).toBeNull();
  });

  test("valid turns survive alongside being re-validated", () => {
    localStorage.setItem(
      "ai:thread/t2",
      JSON.stringify([
        {
          question: "q",
          parts: [{ type: "text", text: "ok", isStreaming: false }],
          status: "done",
        },
      ])
    );
    const turns = loadCachedThread("t2");
    expect(turns).toHaveLength(1);
    expect(turns[0]?.parts[0]?.type).toBe("text");
  });
});
