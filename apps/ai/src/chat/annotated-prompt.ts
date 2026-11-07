import type { LoopState } from "../tools/loop";
import { findMatchingHistoryBlock, formatUserMessage } from "./tool-data";

/**
 * Prompt builder for the annotated user message (tool-data contract):
 * fresh results embed as <tool-data> blocks; results byte-identical to
 * a block already in raw history become <tool-data-ref> (GLM reuses the
 * history copy); the question rides last inside <user>.
 */

const HISTORY_LOOKBACK = 10;

interface HistoryLike {
  messages: Array<{ role: string; text: string }>;
}

export interface BuildPromptInput {
  /** Raw prior messages, newest first (already recalled). */
  history: HistoryLike;
  now?: Date;
  question: string;
  state: LoopState;
}

/** (tool, payload) pairs present in this turn's loop state. */
export function stateToolPayloads(state: LoopState): Array<{
  tool: string;
  period: string;
  data: unknown;
}> {
  const period = state.period ?? "today";
  const out: Array<{ tool: string; period: string; data: unknown }> = [];
  if (state.salesSummary !== undefined) {
    out.push({ tool: "sales_summary", period, data: state.salesSummary });
  }
  if (state.topProducts !== undefined) {
    out.push({ tool: "top_products", period, data: state.topProducts });
  }
  if (state.lowStock !== undefined) {
    out.push({ tool: "low_stock", period: "all_time", data: state.lowStock });
  }
  if (state.shiftCashHistory !== undefined) {
    out.push({
      tool: "shift_cash_history",
      period,
      data: state.shiftCashHistory,
    });
  }
  if (state.walletBalances !== undefined) {
    out.push({
      tool: "wallet_balances",
      period: "all_time",
      data: state.walletBalances,
    });
  }
  return out;
}

export function buildAnnotatedPrompt(input: BuildPromptInput): string {
  const now = input.now ?? new Date();
  const fetchedAt = now.toISOString();
  // Raw (un-observed) tail only — blocks older than the lookback window
  // are treated as gone, because OM may have compressed them out of
  // GLM's context; referencing invisible data would hallucinate.
  const history = input.history.messages
    .slice(0, HISTORY_LOOKBACK)
    .filter((m) => m.role === "user")
    .map((m) => m.text);

  const blocks: Array<{
    tool: string;
    period: string;
    fetchedAt: string;
    data: unknown;
  }> = [];
  const refs: Array<{ tool: string; period: string }> = [];
  for (const { tool, period, data } of stateToolPayloads(input.state)) {
    const match = findMatchingHistoryBlock(history, tool, period, data);
    if (match) {
      refs.push({ tool, period });
    } else {
      blocks.push({ tool, period, fetchedAt, data });
    }
  }
  return formatUserMessage({ blocks, refs, question: input.question });
}
