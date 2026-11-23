import { fetch as tauriFetch } from "@tauri-apps/plugin-http";
import { DeviceStorage } from "~/lib/auth/device";
import { AuthStorage } from "~/lib/auth/storage";
import { createLogger } from "~/lib/utils/logger";

const log = createLogger({ domain: "AI", module: "sse" });

/** One event on the AI worker's SSE wire (smoke-tested contract). */
export type AiChatEvent =
  | { type: "phase"; phase: string }
  | { type: "thinking-delta"; text: string }
  | { type: "tool"; tool: string; status: "running" | "done"; rows?: number }
  | { type: "delta"; text: string }
  | { type: "done" }
  | { type: "error"; message: string };

const KNOWN_EVENT_TYPES = new Set([
  "phase",
  "thinking-delta",
  "tool",
  "delta",
  "done",
  "error",
]);

const RAW_AI_URL =
  (import.meta.env.VITE_AI_URL as string | undefined) ??
  "http://192.168.1.2:3002";

// VITE_AI_URL is documented both as a base URL and as the full chat endpoint
// (deploy script prints https://host/ai/v1/chat). Normalize to the base so
// path appends (/v1/me, /v1/chat) never double the suffix.
const AI_URL = RAW_AI_URL.replace(/\/v1\/chat\/?$/, "");

export interface AiChatStart {
  readonly question: string;
  readonly threadId: string;
}

export interface AiChatTransport {
  /** GET a JSON endpoint (e.g. /v1/me) with the same auth headers. */
  getJson(path: string, signal?: AbortSignal): Promise<unknown>;
  postSse(path: string, body: unknown, signal?: AbortSignal): Promise<Response>;
}

/** Real transport: device/cloud bearer + JSON POST returning an SSE stream. */
export const defaultAiTransport: AiChatTransport = {
  async getJson(path, signal) {
    const token =
      (await DeviceStorage.getToken()) ?? (await AuthStorage.getToken());
    const headers: Record<string, string> = {};
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const response = await tauriFetch(`${AI_URL}${path}`, {
      headers,
      signal,
    });
    if (!response.ok) {
      throw new Error(`AI_SERVICE_ERROR ${response.status}`);
    }
    return response.json();
  },
  async postSse(path, body, signal) {
    // DEVICE token FIRST: the authorize endpoint's path 1 is device-first
    // (bound staff role) — a stale cloud session must never shadow it
    // (real on-device 401). Cloud session is the fallback for owners who
    // logged in by email without joining a device.
    const token =
      (await DeviceStorage.getToken()) ?? (await AuthStorage.getToken());
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    // Wire contract (worker route): { message, threadId } — the client's
    // "question" is the worker's "message".
    const payload = body as { question?: string };
    // Plugin fetch (Rust-proxied): the Android webview's fetch dies before
    // reaching external origins — same fix as eden.ts's authFetcher. The
    // plugin's Response.body IS a ReadableStream, so SSE parsing is unchanged.
    return tauriFetch(`${AI_URL}${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        message: payload.question,
        threadId: (body as { threadId?: string }).threadId,
      }),
      signal,
    });
  },
};

/**
 * Parse one SSE frame (`data: {json}`) into an AiChatEvent. Unknown or
 * malformed frames are dropped (return undefined) rather than throwing —
 * a bad frame must never kill a streaming answer mid-turn.
 */
export function parseAiSseFrame(frame: string): AiChatEvent | undefined {
  const line = frame
    .split("\n")
    .filter((l) => l.startsWith("data:"))
    .map((l) => l.slice(5).trim())
    .find((l) => l.length > 0);
  if (!line) {
    return;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return;
  }
  if (typeof parsed !== "object" || parsed === null) {
    return;
  }
  const type = (parsed as { type?: unknown }).type;
  if (typeof type !== "string" || !KNOWN_EVENT_TYPES.has(type)) {
    return;
  }
  return parsed as AiChatEvent;
}

/**
 * Incremental SSE chunk parser: feed each network chunk, get the complete
 * frames; an incomplete trailing frame is carried via the returned buffer
 * (pass it back as `carry` on the next chunk). With `final`, a leftover
 * unterminated frame is parsed instead of carried — used at stream end.
 */
export function parseAiSseChunk(
  chunk: string,
  carry = "",
  final = false
): { events: AiChatEvent[]; rest: string } {
  const combined = carry + chunk;
  const frames = combined.split("\n\n");
  // The last element is either "" (clean terminator) or a partial frame.
  const rest = frames.pop() ?? "";
  const events: AiChatEvent[] = [];
  for (const frame of frames) {
    const event = parseAiSseFrame(frame);
    if (event) {
      events.push(event);
    }
  }
  if (final && rest.trim().length > 0) {
    const event = parseAiSseFrame(rest);
    if (event) {
      events.push(event);
    }
    return { events, rest: "" };
  }
  return { events, rest };
}

export interface StreamAiChatResult {
  readonly answer: string;
  readonly events: AiChatEvent[];
}

/**
 * POST one chat turn and consume the SSE stream, invoking `onEvent` for each
 * wire event in order. Resolves with the full answer text once `done` (or
 * immediately when the stream errors — the error event travels the wire).
 */
export async function streamAiChat(
  start: AiChatStart,
  onEvent: (event: AiChatEvent) => void,
  transport: AiChatTransport = defaultAiTransport,
  signal?: AbortSignal
): Promise<StreamAiChatResult> {
  const response = await transport.postSse(
    "/v1/chat",
    { question: start.question, threadId: start.threadId },
    signal
  );
  if (!(response.ok && response.body)) {
    let detail = "";
    try {
      detail = await response.text();
    } catch {
      // Body unreadable — status code alone is the evidence.
    }
    log.error("chat_http_error", {
      status: response.status,
      path: "/v1/chat",
    });
    throw new Error(
      `AI_SERVICE_ERROR ${response.status}${detail ? `: ${detail}` : ""}`
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const events: AiChatEvent[] = [];
  let answer = "";

  const handle = (event: AiChatEvent) => {
    events.push(event);
    if (event.type === "delta") {
      answer += event.text;
    }
    onEvent(event);
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    const decoded = decoder.decode(value, { stream: true });
    const { events: parsed, rest } = parseAiSseChunk(decoded, buffer);
    buffer = rest;
    for (const event of parsed) {
      handle(event);
    }
  }
  // Flush any final frame the stream ended without a terminator for.
  const { events: flushed } = parseAiSseChunk("", buffer, true);
  for (const event of flushed) {
    handle(event);
  }

  log.info("chat_stream_done", {
    threadId: start.threadId,
    events: events.length,
  });
  return { answer, events };
}
