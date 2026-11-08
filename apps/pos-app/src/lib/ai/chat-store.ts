import { createStore, produce, reconcile } from "solid-js/store";

/**
 * Chat state for the assistant page — ported from sakti-code's session
 * store pattern. The core invariant: parts are mutated IN PLACE via
 * produce() so their object references stay stable across streaming
 * tokens. The timeline keys steps by part reference; replacing part
 * objects on every token would remount steps (replaying the Markdown
 * animation and resetting collapsed state) — the original sin this store
 * exists to prevent.
 */

export type AiPart =
  | { type: "thinking"; text: string; isStreaming: boolean; endedAt?: number }
  | { type: "tool"; tool: string; status: "running" | "done"; rows?: number }
  | { type: "text"; text: string; isStreaming: boolean };

export interface AiTurn {
  error?: string;
  id: string;
  parts: AiPart[];
  question: string;
  status: "streaming" | "done" | "error";
}

export interface ChatStoreData {
  turns: AiTurn[];
}

export interface ChatActions {
  /** Opens a tool part; finalizes the previous part in place. */
  addToolCall: (tool: string) => void;
  /** Appends a text delta to the open text part (or opens one). */
  appendText: (delta: string) => void;
  /** Appends a thinking delta to the open thinking part (or opens one). */
  appendThinking: (delta: string) => void;
  /** Marks the matching running tool part done, in place. */
  completeToolCall: (tool: string, rows?: number) => void;
  /** Marks the in-flight turn errored with a user-facing message. */
  failTurn: (error: string) => void;
  /** Closes all parts and marks the in-flight turn done. */
  finalizeTurn: () => void;
  /** Replaces all turns (cache hydration) with reconciled plain data. */
  hydrate: (turns: AiTurn[]) => void;
  /** Snapshot of the in-flight turn as plain JSON-safe data (for cache). */
  snapshotInFlight: () => AiTurn | null;
  /** Opens a new in-flight turn with the user's question. */
  startTurn: (question: string) => void;
}

export interface ChatStore {
  actions: ChatActions;
  store: ChatStoreData;
}

let turnSeq = 0;

export function createChatStore(): ChatStore {
  const [store, setStore] = createStore<ChatStoreData>({ turns: [] });

  /** Mutate the in-flight (last, streaming) turn in place. */
  function mutateInFlight(fn: (turn: AiTurn) => void): void {
    const idx = store.turns.length - 1;
    const turn = store.turns.at(idx);
    if (!turn || turn.status !== "streaming") {
      return;
    }
    setStore("turns", idx, produce(fn));
  }

  /** Finalize the previous part on its existing reference (stable identity). */
  function finalizePrevious(parts: AiPart[]): void {
    const last = parts.at(-1);
    if (last === undefined) {
      return;
    }
    if (last.type === "thinking") {
      if (last.endedAt === undefined) {
        last.endedAt = Date.now();
      }
      last.isStreaming = false;
    } else if (last.type === "text") {
      last.isStreaming = false;
    }
  }

  const actions: ChatActions = {
    startTurn(question) {
      turnSeq += 1;
      const turn: AiTurn = {
        id: `turn-${Date.now()}-${turnSeq}`,
        question,
        parts: [],
        status: "streaming",
      };
      setStore("turns", (prev) => [...prev, turn]);
    },

    appendThinking(delta) {
      mutateInFlight((turn) => {
        const last = turn.parts.at(-1);
        if (
          last !== undefined &&
          last.type === "thinking" &&
          last.isStreaming
        ) {
          // In-place append: the part reference stays stable across tokens
          // so the timeline does not remount the thinking step.
          last.text += delta;
          return;
        }
        finalizePrevious(turn.parts);
        turn.parts.push({ type: "thinking", text: delta, isStreaming: true });
      });
    },

    appendText(delta) {
      mutateInFlight((turn) => {
        const last = turn.parts.at(-1);
        if (last !== undefined && last.type === "text" && last.isStreaming) {
          last.text += delta;
          return;
        }
        finalizePrevious(turn.parts);
        turn.parts.push({ type: "text", text: delta, isStreaming: true });
      });
    },

    addToolCall(tool) {
      mutateInFlight((turn) => {
        finalizePrevious(turn.parts);
        turn.parts.push({ type: "tool", tool, status: "running" });
      });
    },

    completeToolCall(tool, rows) {
      mutateInFlight((turn) => {
        // Mutate the matching running tool part in place — completing must
        // not produce a new object (that would remount the tool row).
        for (const part of turn.parts) {
          if (
            part.type === "tool" &&
            part.tool === tool &&
            part.status === "running"
          ) {
            part.status = "done";
            part.rows = rows;
            break;
          }
        }
      });
    },

    finalizeTurn() {
      mutateInFlight((turn) => {
        finalizePrevious(turn.parts);
        turn.status = "done";
      });
    },

    failTurn(error) {
      mutateInFlight((turn) => {
        finalizePrevious(turn.parts);
        turn.status = "error";
        turn.error = error;
      });
    },

    hydrate(turns) {
      setStore("turns", reconcile(turns));
    },

    snapshotInFlight() {
      const turn = store.turns.at(-1);
      if (!turn || turn.status !== "done") {
        return null;
      }
      return JSON.parse(JSON.stringify(turn)) as AiTurn;
    },
  };

  return { actions, store };
}
