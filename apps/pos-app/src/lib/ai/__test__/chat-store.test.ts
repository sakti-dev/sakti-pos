import { vi } from "vitest";
import { createChatStore } from "../chat-store";

/**
 * Reference-stability contract (ported from sakti-code's session store
 * tests): streaming tokens must MUTATE parts in place — a new object on
 * every token remounts timeline steps (Markdown animation replays,
 * collapsed state resets).
 */

describe("createChatStore — reference stability", () => {
  test("appendText mutates the SAME text part object across tokens", () => {
    const session = createChatStore();
    session.actions.startTurn("q");
    session.actions.appendText("a");
    const before = session.store.turns[0]?.parts.at(-1);
    session.actions.appendText("b");
    session.actions.appendText("c");
    const after = session.store.turns[0]?.parts.at(-1);
    expect(after).toBe(before);
    expect(after?.type === "text" && after.text).toBe("abc");
  });

  test("appendThinking mutates the SAME thinking part object", () => {
    const session = createChatStore();
    session.actions.startTurn("q");
    session.actions.appendThinking("t1");
    const before = session.store.turns[0]?.parts.at(-1);
    session.actions.appendThinking("t2");
    expect(session.store.turns[0]?.parts.at(-1)).toBe(before);
  });
});

describe("createChatStore — streaming lifecycle", () => {
  test("full happy path: thinking -> tool -> text -> done", () => {
    const session = createChatStore();
    session.actions.startTurn("omzet?");
    expect(session.store.turns).toHaveLength(1);
    expect(session.store.turns[0]?.status).toBe("streaming");

    session.actions.appendThinking("mikir");
    session.actions.addToolCall("request_data");
    const toolPart = session.store.turns[0]?.parts.at(-1);
    session.actions.completeToolCall("request_data", 5);
    expect(toolPart?.type === "tool" && toolPart.status).toBe("done");
    expect(toolPart?.type === "tool" && toolPart.rows).toBe(5);

    // Tool done finalizes nothing else; text opens a fresh part.
    session.actions.appendText("Jawaban.");
    session.actions.finalizeTurn();

    const turn = session.store.turns[0];
    expect(turn?.parts.map((p) => p.type)).toEqual([
      "thinking",
      "tool",
      "text",
    ]);
    expect(turn?.status).toBe("done");
    // All streaming flags closed on finalize.
    for (const part of turn?.parts ?? []) {
      if (part.type === "text" || part.type === "thinking") {
        expect(part.isStreaming).toBe(false);
      }
    }
  });

  test("thinking part closes when text begins (no interleaved streaming)", () => {
    const session = createChatStore();
    session.actions.startTurn("q");
    session.actions.appendThinking("mikir");
    const thinkingPart = session.store.turns[0]?.parts.at(-1);
    session.actions.appendText("jawab");
    expect(
      thinkingPart?.type === "thinking" && thinkingPart.endedAt
    ).toBeTypeOf("number");
    expect(thinkingPart?.type === "thinking" && thinkingPart.isStreaming).toBe(
      false
    );
  });

  test("snapshotInFlight returns plain JSON-safe turn only when done", () => {
    const session = createChatStore();
    session.actions.startTurn("q");
    session.actions.appendText("a");
    expect(session.actions.snapshotInFlight()).toBeNull();
    session.actions.finalizeTurn();
    const snap = session.actions.snapshotInFlight();
    expect(snap?.status).toBe("done");
    expect(JSON.parse(JSON.stringify(snap))).toEqual(snap);
  });
});

describe("createChatStore — error path", () => {
  test("failTurn marks error and keeps parts", () => {
    const session = createChatStore();
    session.actions.startTurn("q");
    session.actions.appendText("sebagian");
    session.actions.failTurn("boom");
    const turn = session.store.turns[0];
    expect(turn?.status).toBe("error");
    expect(turn?.error).toBe("boom");
    expect(turn?.parts).toHaveLength(1);
  });
});

describe("createChatStore — hydration", () => {
  test("hydrate replaces turns with reconciled cached turns", async () => {
    const storeModule = await import("solid-js/store");
    const reconcile = storeModule.reconcile;
    const session = createChatStore();
    session.actions.hydrate([
      {
        id: "turn-1",
        question: "omzet?",
        parts: [{ type: "text", text: "jawaban", isStreaming: false }],
        status: "done",
      },
    ]);
    expect(session.store.turns).toHaveLength(1);
    expect(session.store.turns[0]?.parts[0]).toEqual({
      type: "text",
      text: "jawaban",
      isStreaming: false,
    });
    expect(reconcile).toBeTypeOf("function");
  });
});

describe("createChatStore — retry in place", () => {
  test("resetTurn re-opens the errored turn without appending a duplicate", () => {
    const session = createChatStore();
    session.actions.startTurn("kenapa stok salah?");
    session.actions.failTurn("AI_SERVICE_ERROR 500");
    expect(session.store.turns).toHaveLength(1);
    expect(session.store.turns[0]?.status).toBe("error");

    session.actions.resetTurn(session.store.turns[0]?.id ?? "");

    // SAME turn slot reused — no second user bubble, error cleared.
    expect(session.store.turns).toHaveLength(1);
    expect(session.store.turns[0]?.status).toBe("streaming");
    expect(session.store.turns[0]?.parts).toHaveLength(0);
    expect(session.store.turns[0]?.error).toBeUndefined();
  });

  test("post-reset deltas stream into the retried turn, not the last one", () => {
    const session = createChatStore();
    session.actions.startTurn("q lama");
    session.actions.failTurn("gagal");
    session.actions.startTurn("q baru");
    session.actions.finalizeTurn();

    // Retry the OLDER failed turn while a newer done turn exists.
    session.actions.resetTurn(session.store.turns[0]?.id ?? "");
    session.actions.appendText("jawaban retry");

    expect(session.store.turns[0]?.parts.at(-1)).toMatchObject({
      type: "text",
      text: "jawaban retry",
    });
    expect(session.store.turns[1]?.parts).toHaveLength(0);
    session.actions.finalizeTurn();
    expect(session.store.turns[0]?.status).toBe("done");
    expect(session.store.turns[1]?.status).toBe("done");
  });

  test("resetTurn is a no-op on a streaming turn", () => {
    const session = createChatStore();
    session.actions.startTurn("q");
    session.actions.appendText("parsial");
    session.actions.resetTurn(session.store.turns[0]?.id ?? "");
    expect(session.store.turns[0]?.parts).toHaveLength(1);
    expect(session.store.turns[0]?.parts[0]).toMatchObject({ text: "parsial" });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});
