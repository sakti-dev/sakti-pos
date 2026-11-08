import { describe, expect, test } from "vitest";
import { type AiChatEvent, parseAiSseChunk, parseAiSseFrame } from "../sse";

describe("parseAiSseFrame", () => {
  test("parses a data frame into its event", () => {
    const event = parseAiSseFrame('data: {"type":"delta","text":"hai"}');
    expect(event).toEqual({ type: "delta", text: "hai" });
  });

  test("returns undefined for empty frames and comment lines", () => {
    expect(parseAiSseFrame("")).toBeUndefined();
    expect(parseAiSseFrame(": keepalive")).toBeUndefined();
    expect(parseAiSseFrame("event: ping")).toBeUndefined();
  });

  test("returns undefined for invalid JSON instead of throwing", () => {
    expect(parseAiSseFrame("data: {not json")).toBeUndefined();
  });

  test("returns undefined for JSON without a known type", () => {
    expect(parseAiSseFrame('data: {"type":"unknown-thing"}')).toBeUndefined();
    expect(parseAiSseFrame('data: {"noType":true}')).toBeUndefined();
  });
});

describe("parseAiSseChunk", () => {
  test("parses complete double-newline-separated frames", () => {
    const chunk =
      'data: {"type":"phase","phase":"guarding"}\n\ndata: {"type":"delta","text":"halo"}\n\n';
    expect(parseAiSseChunk(chunk)).toEqual({
      events: [
        { type: "phase", phase: "guarding" },
        { type: "delta", text: "halo" },
      ],
      rest: "",
    });
  });

  test("buffers a trailing partial frame across chunks", () => {
    const first =
      'data: {"type":"thinking-delta","text":"berpikir"}\n\ndata: {"type":"del';
    const second = 'ta","text":"selesai"}\n\n';
    expect(parseAiSseChunk(first)).toEqual({
      events: [{ type: "thinking-delta", text: "berpikir" }],
      rest: 'data: {"type":"del',
    });
    expect(parseAiSseChunk(second, 'data: {"type":"del')).toEqual({
      events: [{ type: "delta", text: "selesai" }],
      rest: "",
    });
  });

  test("flushes a complete-but-unterminated frame at stream end", () => {
    expect(parseAiSseChunk("", 'data: {"type":"done"}', true)).toEqual({
      events: [{ type: "done" }],
      rest: "",
    });
    // Truncated JSON is dropped, never thrown.
    expect(parseAiSseChunk("", 'data: {"type":"don', true)).toEqual({
      events: [],
      rest: "",
    });
  });
});

describe("event vocabulary", () => {
  test("accepts exactly the smoke-tested wire contract", () => {
    const events: AiChatEvent[] = [
      { type: "phase", phase: "guarding" },
      { type: "phase", phase: "answering" },
      { type: "thinking-delta", text: "..." },
      { type: "tool", tool: "request_data", status: "running" },
      { type: "tool", tool: "request_data", status: "done", rows: 5 },
      { type: "delta", text: "Penjualan" },
      { type: "done" },
      { type: "error", message: "boom" },
    ];
    // Type-level: this array must be assignable. Runtime sanity: parse each.
    for (const event of events) {
      expect(parseAiSseFrame(`data: ${JSON.stringify(event)}`)).toEqual(event);
    }
  });
});
