import { createLogger } from "~/lib/utils/logger";
import { appendCachedTurn, loadCachedThread } from "./cache";
import { createChatStore } from "./chat-store";
import {
  type AiChatEvent,
  type AiChatTransport,
  defaultAiTransport,
  streamAiChat,
} from "./sse";
import { createTokenBatcher } from "./token-batcher";

const log = createLogger({ domain: "AI", module: "client" });

export type { AiChatTransport };

/** Stable identity fields the client derives its thread from. */
export interface AiIdentity {
  merchantId: string;
  principalId: string;
  role: string;
}

/**
 * ONE thread per principal, derived — never stored. The id survives
 * reinstalls (re-derived after auth) and owner/manager threads never mix.
 */
export const threadIdFor = (principalId: string): string =>
  `ai-thread-${principalId}`;

/**
 * Fetch the caller's identity from the AI worker (GET /v1/me). Throws on
 * failure — the caller decides how to degrade (offline banner, retry).
 */
export async function fetchAiIdentity(
  transport: AiChatTransport = defaultAiTransport
): Promise<AiIdentity> {
  const payload = (await transport.getJson("/v1/me")) as {
    principalId?: unknown;
    role?: unknown;
    merchantId?: unknown;
  };
  if (
    typeof payload?.principalId !== "string" ||
    typeof payload?.role !== "string" ||
    typeof payload?.merchantId !== "string"
  ) {
    throw new Error("Identity response malformed");
  }
  return {
    principalId: payload.principalId,
    role: payload.role,
    merchantId: payload.merchantId,
  };
}

export interface AiChatSession {
  actions: ReturnType<typeof createChatStore>["actions"];
  /**
   * Send a question as a NEW turn, or — with `opts.turnId` — retry an
   * existing (errored) turn in place: it is reset and re-streamed, not
   * duplicated below the failure.
   */
  send: (
    question: string,
    threadId: string,
    opts?: { turnId?: string }
  ) => Promise<void>;
  store: ReturnType<typeof createChatStore>["store"];
}

/**
 * Create a chat session: a chat store plus the streaming send loop that
 * drives it from the SSE wire. Text/thinking deltas are microtask-batched
 * so a long answer never runs a store mutation per token. The finished
 * turn is snapshotted into the answer cache for offline readback.
 */
export function createAiChatSession(
  transport: AiChatTransport = defaultAiTransport
): AiChatSession {
  const session = createChatStore();
  const { store, actions } = session;
  const batcher = createTokenBatcher((key, text) => {
    if (key === "thinking") {
      actions.appendThinking(text);
    } else {
      actions.appendText(text);
    }
  });

  const onEvent = (event: AiChatEvent): void => {
    switch (event.type) {
      case "phase":
        // Phases carry no UI payload today; the page keys off turn status.
        break;
      case "thinking-delta":
        batcher.append("thinking", event.text);
        break;
      case "delta":
        batcher.append("text", event.text);
        break;
      case "tool":
        batcher.dispose();
        if (event.status === "running") {
          actions.addToolCall(event.tool);
        } else {
          actions.completeToolCall(event.tool, event.rows);
        }
        break;
      case "error":
        batcher.dispose();
        actions.failTurn(event.message);
        break;
      case "done":
        batcher.dispose();
        actions.finalizeTurn();
        break;
      default:
        break;
    }
  };

  return {
    store,
    actions,
    async send(
      question: string,
      threadId: string,
      opts?: { turnId?: string }
    ): Promise<void> {
      if (!navigator.onLine) {
        log.warn("send_blocked_offline", { threadId });
        if (opts?.turnId === undefined) {
          actions.startTurn(question);
        } else {
          actions.resetTurn(opts.turnId);
        }
        actions.failTurn(
          "Butuh internet untuk mengirim pesan. Jawaban tersimpan tetap bisa dibuka."
        );
        return;
      }
      if (opts?.turnId === undefined) {
        actions.startTurn(question);
      } else {
        actions.resetTurn(opts.turnId);
      }
      log.info("send", { threadId, questionLength: question.length });
      try {
        await streamAiChat({ question, threadId }, onEvent, transport);
      } catch (error) {
        log.error("send_failed", { threadId, error: String(error) });
        actions.failTurn(
          error instanceof Error
            ? error.message
            : "Terjadi kesalahan tak terduga."
        );
      }
      // Cache the finished turn as plain JSON (offline readback).
      const snapshot = session.actions.snapshotInFlight();
      if (snapshot) {
        appendCachedTurn(threadId, {
          question: snapshot.question,
          parts: snapshot.parts,
          status: snapshot.status,
          error: snapshot.error,
        });
      }
    },
  };
}

/** Hydrate a session's store from the cached thread (offline readback). */
export function hydrateSession(session: AiChatSession, threadId: string): void {
  session.actions.hydrate(
    loadCachedThread(threadId).map((turn, i) => ({
      ...turn,
      id: `cached-${threadId}-${i}`,
    }))
  );
}
