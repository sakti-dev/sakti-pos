import {
  findMatchingHistoryBlock,
  formatToolDataBlock,
  formatToolDataRef,
} from "../chat/tool-data";
import type { RouterQuestionId } from "../decision/router";
import type { RouterAnswers } from "../decision/router-log";
import type { AiDb, Period, ToolContext } from "./context";
import { type ClassifierPort, type LoopState, runLoop } from "./loop";

/**
 * request_data — the snap subagent GLM can call (design D3 v2): GLM
 * distills what it needs into a specific natural-language request; the
 * snap loop classifies it, fetches, and returns tool-data blocks.
 *
 * Verification contract (staleness guard): the fetch ALWAYS runs — it
 * is how we know whether anything changed. When the fresh result is
 * byte-identical to a <tool-data> block already in raw history, the
 * tool returns only a <tool-data-ref> instead of re-sending the JSON;
 * GLM reuses its history copy. Every failure path (history miss,
 * unparseable) returns fresh data — worst case is today's behavior.
 */

/** Max request_data invocations per GLM turn. */
export const MAX_REQUESTS_PER_TURN = 1;

export interface RequestDataDeps {
  /** Per-turn invocation counter, owned by the caller (route creates
   * fresh deps per request so the cap resets each turn). */
  calls?: number;
  classifier: ClassifierPort;
  ctx: ToolContext;
  db: AiDb;
  /** Raw prior messages, NEWEST first. */
  history: { messages: Array<{ role: string; text: string }> };
  now: Date;
}

export interface RequestDataInput {
  /** Explicit range start (ISO date) — GLM supplies this for custom
   * ranges ("tanggal 1–15 Oktober"); overrides snap's period. */
  from?: string;
  /** Keyword filter — narrows name-matched tools (product_sales,
   * recipes) to rows whose name contains every token. */
  filter?: string;
  /** Distilled, self-contained data request in Indonesian. */
  request: string;
  /** Explicit range end (ISO date, inclusive). */
  to?: string;
}

/** History lookback for the skip check (messages, newest first). */
const HISTORY_LOOKBACK = 10;

export async function runRequestData(
  deps: RequestDataDeps,
  input: RequestDataInput
): Promise<string> {
  deps.calls = (deps.calls ?? 0) + 1;
  if (deps.calls > MAX_REQUESTS_PER_TURN) {
    return `Batas permintaan data sudah mencapai ${MAX_REQUESTS_PER_TURN}x per pertanyaan. Gunakan data yang sudah ada untuk menjawab.`;
  }

  let fixedPeriod: Period | undefined;
  if (input.from && input.to) {
    fixedPeriod = { from: input.from, to: input.to };
  }
  const outcome = await runLoop(
    deps.db,
    deps.ctx,
    deps.classifier,
    input.request,
    deps.now,
    undefined,
    fixedPeriod,
    input.filter
  );

  if (outcome.kind === "fallback-low-confidence") {
    return "Permintaan tidak cukup spesifik untuk dipecahkan menjadi data. Rumuskan data apa yang dibutuhkan (metrik + entitas + periode) lalu panggil lagi.";
  }

  return formatStateAsBlocks(outcome.state, deps.history);
}

/** Render loop-state tool results as blocks, skipping history duplicates. */
export function formatStateAsBlocks(
  state: LoopState,
  history: { messages: Array<{ role: string; text: string }> }
): string {
  const period = state.period ?? "today";
  const parts: string[] = [];
  const entries: Array<{ tool: string; p: string; data: unknown }> = [];
  if (state.salesSummary !== undefined) {
    entries.push({
      tool: "sales_summary",
      p: period,
      data: state.salesSummary,
    });
  }
  if (state.topProducts !== undefined) {
    entries.push({ tool: "top_products", p: period, data: state.topProducts });
  }
  if (state.lowStock !== undefined) {
    entries.push({ tool: "low_stock", p: "all_time", data: state.lowStock });
  }
  if (state.shiftCashHistory !== undefined) {
    entries.push({
      tool: "shift_cash_history",
      p: period,
      data: state.shiftCashHistory,
    });
  }
  if (state.walletBalances !== undefined) {
    entries.push({
      tool: "wallet_balances",
      p: "all_time",
      data: state.walletBalances,
    });
  }
  if (state.salesTrend !== undefined) {
    entries.push({ tool: "sales_trend", p: period, data: state.salesTrend });
  }
  if (state.categorySales !== undefined) {
    entries.push({
      tool: "category_sales",
      p: period,
      data: state.categorySales,
    });
  }
  if (state.cashExpenses !== undefined) {
    entries.push({
      tool: "cash_expenses",
      p: period,
      data: state.cashExpenses,
    });
  }
  if (state.recipes !== undefined) {
    entries.push({ tool: "recipes", p: "all_time", data: state.recipes });
  }
  if (entries.length === 0) {
    return "Tidak ada data yang tersedia untuk permintaan ini. Katakan terus terang bahwa datanya tidak tersedia — jangan mengarang.";
  }
  const recent = history.messages.slice(0, HISTORY_LOOKBACK);
  for (const { tool, p, data } of entries) {
    const match = findMatchingHistoryBlock(
      recent.map((m) => m.text),
      tool,
      p,
      data
    );
    if (match) {
      parts.push(formatToolDataRef(tool, p));
    } else {
      parts.push(formatToolDataBlock(tool, p, new Date().toISOString(), data));
    }
  }
  return parts.join("\n");
}

/** Re-exported for the Mastra tool wrapper's snap wiring. */
export type { RouterAnswers, RouterQuestionId };
