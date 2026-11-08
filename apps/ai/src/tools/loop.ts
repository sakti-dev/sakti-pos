import type { RouterAnswers } from "../decision/router-log";
import { boolProbability, choiceKey } from "../decision/router-log";
import { shiftCashHistory, walletBalances } from "./cash";
import type { AiDb, Period, ToolContext } from "./context";
import { lowStock } from "./low-stock";
import { productSales } from "./product-sales";
import { recipes } from "./recipes";
import {
  cashExpenses,
  categoryBreakdown,
  dayOfWeekOmzet,
  hourlyOmzet,
} from "./reports";
import { salesSummary } from "./sales";
import { logToolExecution } from "./tool-log";
import { topProducts } from "./top-products";

/** Period keys the router's `period` question can answer. */
export type PeriodKey =
  | "today"
  | "yesterday"
  | "last_week"
  | "last_month"
  | "this_week"
  | "this_month"
  | "all_time";

const CONFIDENCE_FLOOR = 0.6;
export const MAX_ROUNDS = 3;

/**
 * Compact tool-result state handed to synthesis (D5). Small by design:
 * aggregates only, never raw rows, so the GLM prompt stays bounded.
 */
export interface SalesTrendResult {
  dow: Awaited<ReturnType<typeof dayOfWeekOmzet>>;
  hourly: Awaited<ReturnType<typeof hourlyOmzet>>;
}

export interface LoopState {
  cashExpenses?: Awaited<ReturnType<typeof cashExpenses>>;
  categorySales?: Awaited<ReturnType<typeof categoryBreakdown>>;
  lowStock?: Awaited<ReturnType<typeof lowStock>>;
  period?: PeriodKey;
  productSales?: Awaited<ReturnType<typeof productSales>>;
  recipes?: Awaited<ReturnType<typeof import("./recipes").recipes>>;
  rounds: number;
  salesSummary?: Awaited<ReturnType<typeof salesSummary>>;
  salesTrend?: SalesTrendResult;
  shiftCashHistory?: Awaited<ReturnType<typeof shiftCashHistory>>;
  toolsRun: string[];
  topProducts?: Awaited<ReturnType<typeof topProducts>>;
  walletBalances?: Awaited<ReturnType<typeof walletBalances>>;
}

export type LoopOutcome =
  | { kind: "sufficient"; state: LoopState }
  | { kind: "cap-exceeded"; state: LoopState }
  | { kind: "oscillation"; state: LoopState }
  | { kind: "fallback-low-confidence"; state: LoopState };

/** Classification contract the loop drives (stubbed in tests). */
export interface ClassifierPort {
  decide(
    state: LoopState,
    question: string
  ): Promise<{
    answers: RouterAnswers;
    /** Unused since the GLM-driven refactor (the round-1 floor is
     * retired — GLM decides whether fetched data is useful). Kept
     * optional for fixture compatibility. */
    minConfidence?: number;
  }>;
}

const TOOL_BY_FLAG = [
  ["need_sales_summary", "sales_summary"],
  ["need_top_products", "top_products"],
  ["need_low_stock", "low_stock"],
  ["need_shift_cash", "shift_cash_history"],
  ["need_wallets", "wallet_balances"],
  ["need_sales_trend", "sales_trend"],
  ["need_category_sales", "category_sales"],
  ["need_expenses", "cash_expenses"],
  ["need_product_sales", "product_sales"],
  ["need_recipes", "recipes"],
] as const;

export function periodToRange(key: PeriodKey, now: Date): Period {
  // Outlets default to Asia/Jakarta (schema default); ranges are ISO
  // UTC bounds covering the WIB day/week/month.
  const WIB = 7 * 3_600_000;
  const local = new Date(now.getTime() + WIB);
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth();
  const d = local.getUTCDate();
  const pad = (n: number) => String(n).padStart(2, "0");
  const iso = (utcMs: number) => new Date(utcMs).toISOString();
  const dayStart = Date.UTC(y, m, d) - WIB;
  if (key === "today") {
    return { from: iso(dayStart), to: iso(dayStart + 86_400_000) };
  }
  if (key === "yesterday") {
    return {
      from: iso(dayStart - 86_400_000),
      to: iso(dayStart),
    };
  }
  if (key === "all_time") {
    // Wide-enough window for any real data; avoids an unbounded query.
    return { from: "2000-01-01T00:00:00.000Z", to: iso(dayStart + 86_400_000) };
  }
  if (key === "last_week") {
    const dow = (local.getUTCDay() + 6) % 7; // Monday=0
    const thisWeekStart = dayStart - dow * 86_400_000;
    return {
      from: iso(thisWeekStart - 7 * 86_400_000),
      to: iso(thisWeekStart),
    };
  }
  if (key === "last_month") {
    return {
      from: iso(Date.UTC(y, m - 1, 1) - WIB),
      to: iso(Date.UTC(y, m, 1) - WIB),
    };
  }
  if (key === "this_week") {
    const dow = (local.getUTCDay() + 6) % 7; // Monday=0
    return {
      from: iso(dayStart - dow * 86_400_000),
      to: iso(dayStart + (7 - dow) * 86_400_000),
    };
  }
  return {
    from: iso(Date.UTC(y, m, 1) - WIB),
    to: iso(Date.UTC(y, m + 1, 1) - WIB),
  };
}

async function executeTool(
  db: AiDb,
  ctx: ToolContext,
  tool: string,
  period: Period,
  filter?: string
): Promise<unknown> {
  switch (tool) {
    case "sales_summary":
      return salesSummary(db, ctx, period);
    case "top_products":
      return topProducts(db, ctx, period, 5);
    case "low_stock":
      return lowStock(db, ctx);
    case "shift_cash_history":
      return shiftCashHistory(db, ctx, period);
    case "wallet_balances":
      return walletBalances(db, ctx);
    case "sales_trend":
      return {
        hourly: await hourlyOmzet(db, ctx, period),
        dow: await dayOfWeekOmzet(db, ctx, period),
      };
    case "category_sales":
      return categoryBreakdown(db, ctx, period);
    case "cash_expenses":
      return cashExpenses(db, ctx, period);
    case "product_sales":
      return productSales(db, ctx, period, filter);
    case "recipes":
      return recipes(db, ctx, filter);
    default:
      return;
  }
}

function assignResult(state: LoopState, tool: string, result: unknown): void {
  switch (tool) {
    case "sales_summary":
      state.salesSummary = result as LoopState["salesSummary"];
      break;
    case "top_products":
      state.topProducts = result as LoopState["topProducts"];
      break;
    case "low_stock":
      state.lowStock = result as LoopState["lowStock"];
      break;
    case "shift_cash_history":
      state.shiftCashHistory = result as LoopState["shiftCashHistory"];
      break;
    case "wallet_balances":
      state.walletBalances = result as LoopState["walletBalances"];
      break;
    case "sales_trend":
      state.salesTrend = result as LoopState["salesTrend"];
      break;
    case "category_sales":
      state.categorySales = result as LoopState["categorySales"];
      break;
    case "cash_expenses":
      state.cashExpenses = result as LoopState["cashExpenses"];
      break;
    case "product_sales":
      state.productSales = result as LoopState["productSales"];
      break;
    case "recipes":
      state.recipes = result as LoopState["recipes"];
      break;
  }
}

export type ToolEventSink = (
  tool: string,
  status: "running" | "done",
  rows?: number
) => void;

/**
 * The classify→execute→sufficiency loop (D3/D5, task 4.6). Deterministic
 * tool picks from per-round classifier booleans; empty results are data;
 * guardrails: MAX_ROUNDS cap, oscillation kill (same tool skipped twice
 * already run + no new picks), confidence floor on round 1.
 * `onToolEvent` streams tool running/done transitions to SSE clients
 * (hybrid thinking protocol — the loop is the only tool executor).
 */
export async function runLoop(
  db: AiDb,
  ctx: ToolContext,
  classifier: ClassifierPort,
  question: string,
  now: Date = new Date(),
  onToolEvent?: ToolEventSink,
  /** Explicit date range from GLM — overrides snap's period answer. */
  fixedPeriod?: Period,
  /** Keyword filter from GLM — narrows name-matched tools. */
  filter?: string
): Promise<LoopOutcome> {
  const state: LoopState = { rounds: 0, toolsRun: [] };
  let lastToolsWanted = "";

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    state.rounds = round;
    const { answers, minConfidence } = await classifier.decide(state, question);

    let period: Period;
    if (fixedPeriod) {
      period = fixedPeriod;
    } else {
      const periodKey = choiceKey(answers.period) as PeriodKey | undefined;
      if (periodKey && !state.period) {
        state.period = periodKey;
      }
      period = periodToRange(state.period ?? "today", now);
    }

    const wanted = TOOL_BY_FLAG.filter(
      ([flag]) => boolProbability(answers[flag]) >= CONFIDENCE_FLOOR
    ).map(([, tool]) => tool);
    const pending = wanted.filter((tool) => !state.toolsRun.includes(tool));

    if (pending.length === 0) {
      if (boolProbability(answers.sufficient) >= CONFIDENCE_FLOOR) {
        return { kind: "sufficient", state };
      }
      // Nothing new wanted but not sufficient: if the classifier keeps
      // repeating the same profile, kill as oscillation instead of
      // burning the remaining rounds.
      const profile = wanted.join(",");
      if (profile === lastToolsWanted && round > 1) {
        return { kind: "oscillation", state };
      }
      lastToolsWanted = profile;
      continue;
    }

    lastToolsWanted = wanted.join(",");
    for (const tool of pending) {
      onToolEvent?.(tool, "running");
      const startedAt = Date.now();
      const result = await executeTool(db, ctx, tool, period, filter);
      const rowCount = Array.isArray(result) ? result.length : undefined;
      logToolExecution({
        merchantId: ctx.merchantId,
        outletId: ctx.outletId,
        tool,
        durationMs: Date.now() - startedAt,
        rowCount,
      });
      onToolEvent?.(tool, "done", rowCount);
      assignResult(state, tool, result);
      state.toolsRun.push(tool);
    }
    // The classifier already saw this round's plan: if it declared the
    // data sufficient once these tools run, don't burn another round.
    if (boolProbability(answers.sufficient) >= CONFIDENCE_FLOOR) {
      return { kind: "sufficient", state };
    }
  }

  return { kind: "cap-exceeded", state };
}
