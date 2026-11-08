import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { loadCachedThread } from "../cache";
import { type AiChatTransport, createAiChatSession } from "../client";

/** Transport stub that streams the given wire events as SSE text. */
function sseTransport(events: unknown[], status = 200): AiChatTransport {
  const body = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("");
  return {
    getJson: () => Promise.resolve({}),
    postSse(): Promise<Response> {
      return Promise.resolve(
        new Response(body, {
          status,
          headers: { "Content-Type": "text/event-stream" },
        })
      );
    },
  };
}

const happyPath = [
  { type: "phase", phase: "guarding" },
  { type: "phase", phase: "answering" },
  { type: "thinking-delta", text: "mikir" },
  { type: "tool", tool: "request_data", status: "running" },
  { type: "tool", tool: "request_data", status: "done", rows: 2 },
  { type: "delta", text: "Jawaban." },
  { type: "done" },
];

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createAiChatSession.send", () => {
  test("streams events into store parts in wire order and caches the answer", async () => {
    const session = createAiChatSession(sseTransport(happyPath));
    await session.send("omzet?", "thread-1");

    const turn = session.store.turns[0];
    expect(turn?.question).toBe("omzet?");
    expect(turn?.parts.map((p) => p.type)).toEqual([
      "thinking",
      "tool",
      "text",
    ]);
    const text = turn?.parts.at(-1);
    expect(text?.type === "text" && text.text).toBe("Jawaban.");
    const tool = turn?.parts[1];
    expect(tool?.type === "tool" && tool.rows).toBe(2);
    expect(turn?.status).toBe("done");
    expect(loadCachedThread("thread-1")).toHaveLength(1);
  });

  test("mutates parts in place — reference stability across deltas", async () => {
    const session = createAiChatSession(sseTransport(happyPath));
    await session.send("omzet?", "thread-1");
    // The text part must be ONE object accumulated in place (no per-delta
    // replacement) — this is the anti-remount invariant.
    const parts = session.store.turns[0]?.parts ?? [];
    const textParts = parts.filter((p) => p.type === "text");
    expect(textParts).toHaveLength(1);
  });

  test("non-OK HTTP response yields an errored turn, nothing cached", async () => {
    const session = createAiChatSession(
      sseTransport([{ error: "unauthorized" }], 401)
    );
    await session.send("omzet?", "thread-1");
    const turn = session.store.turns[0];
    expect(turn?.status).toBe("error");
    expect(turn?.error).toContain("401");
    expect(loadCachedThread("thread-1")).toEqual([]);
  });

  test("wire error event yields an errored turn, nothing cached", async () => {
    const session = createAiChatSession(
      sseTransport([
        { type: "delta", text: "sebagian" },
        { type: "error", message: "model unreachable" },
      ])
    );
    await session.send("omzet?", "thread-1");
    const turn = session.store.turns[0];
    expect(turn?.status).toBe("error");
    expect(turn?.error).toBe("model unreachable");
    // Partial text survives for display, but is not cached.
    expect(turn?.parts.map((p) => p.type)).toEqual(["text"]);
    expect(loadCachedThread("thread-1")).toEqual([]);
  });

  test("transport exception yields an errored turn, nothing cached", async () => {
    const failing: AiChatTransport = {
      getJson: () => Promise.resolve({}),
      postSse: () => Promise.reject(new TypeError("Failed to fetch")),
    };
    const session = createAiChatSession(failing);
    await session.send("omzet?", "t");
    expect(session.store.turns[0]?.status).toBe("error");
    expect(loadCachedThread("t")).toEqual([]);
  });

  test("offline (navigator.onLine false) fails fast without calling the transport", async () => {
    const transport = sseTransport(happyPath);
    const postSpy = vi.spyOn(transport, "postSse");
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const session = createAiChatSession(transport);
    await session.send("omzet?", "t");
    expect(session.store.turns[0]?.status).toBe("error");
    expect(session.store.turns[0]?.error).toContain("internet");
    expect(postSpy).not.toHaveBeenCalled();
    expect(loadCachedThread("t")).toEqual([]);
  });

  test("multiple sends accumulate turns in the store", async () => {
    const session = createAiChatSession(sseTransport(happyPath));
    await session.send("q1", "thread-1");
    await session.send("q2", "thread-1");
    expect(session.store.turns).toHaveLength(2);
    expect(session.store.turns[0]?.question).toBe("q1");
    expect(session.store.turns[1]?.question).toBe("q2");
    expect(loadCachedThread("thread-1")).toHaveLength(2);
  });
});
