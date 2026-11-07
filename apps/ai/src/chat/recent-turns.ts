import type { Memory } from "@mastra/memory";

/**
 * A prior conversation turn, as the snap classifiers' `conversation`
 * state block sees it. `at` is the stored message timestamp (ISO) —
 * snap needs it to reason about staleness ("we discussed stock 3 days
 * ago, so its numbers may be obsolete; re-fetch").
 */
export interface ConversationTurn {
  at: string;
  role: "user" | "assistant";
  text: string;
}

/**
 * The FULL prior conversation (raw stored messages — minus whatever OM
 * has compressed out of the agent's own context) for the snap
 * classifiers' `conversation` state block.
 *
 * The Classifier API is stateless (no memory option) — shared *view*,
 * not shared *memory*: we fetch the raw history explicitly so the guard
 * and router can judge follow-ups in context ("kalau minggu lalu?" after
 * 20 product turns). No summarization or cap: Snap's 384K window
 * absorbs the realistic worst case (~40-50K tokens) safely, and OM's
 * compression targets GLM's context, not ours.
 *
 * Business facts in this block are CONTEXT, never current data —
 * `at` timestamps let snap judge staleness; current numbers must come
 * from the `data` block (freshly fetched tool results).
 *
 * Called BEFORE the current message is persisted, so this returns
 * previous turns only. Sorts ascending (oldest first) for natural
 * reading order in the state JSON.
 */
export async function recentTurns(
  memory: Memory,
  opts: { threadId: string; resourceId: string }
): Promise<ConversationTurn[]> {
  let messages;
  try {
    ({ messages } = await memory.recall({
      threadId: opts.threadId,
      resourceId: opts.resourceId,
      perPage: false,
      orderBy: { field: "createdAt", direction: "DESC" },
    }));
  } catch (error) {
    // Mastra's recall throws when the thread does not exist yet — a brand
    // new conversation must still work, it simply has no prior turns.
    if (error instanceof Error && error.message.includes("No thread found")) {
      return [];
    }
    throw error;
  }
  const turns: ConversationTurn[] = [];
  for (const message of messages) {
    if (message.role !== "user" && message.role !== "assistant") {
      continue;
    }
    const text = message.content.parts
      .filter((part) => part.type === "text")
      .map((part) => (part.type === "text" ? part.text : ""))
      .join(" ")
      .trim();
    if (text.length > 0) {
      turns.push({
        role: message.role,
        text,
        at: message.createdAt.toISOString(),
      });
    }
  }
  return turns.reverse();
}
