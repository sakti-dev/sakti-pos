import { Classifier } from "@mastra/core/classifier";
import { createSubqSnap } from "./subq-adapter";

/**
 * The router classifier (design D3): the loop's engine. Questions are
 * declared once here; every round answers them all in ONE snap call.
 *
 * - Per-tool booleans: "which data do we need next" — multiple can be
 *   true, and the deterministic pick loop (tools.ts) turns answers into
 *   drizzle calls.
 * - `period`: the time range the question refers to.
 * - `sufficient`: "given the question and everything fetched so far, can
 *   this be answered well?" — the loop's exit condition.
 */
export const ROUTER_QUESTIONS = {
  need_sales_summary: {
    type: "boolean",
    instructions:
      "Does answering this require order totals or revenue data (how much was sold)?",
  } as const,
  need_top_products: {
    type: "boolean",
    instructions:
      "Does answering this require per-product sales ranking (which products sold most or least)?",
  } as const,
  need_low_stock: {
    type: "boolean",
    instructions:
      "Does answering this require stock or inventory levels — what is running low, what is overstocked, or how much remains?",
  } as const,
  need_shift_cash: {
    type: "boolean",
    instructions:
      "Does answering this require cash shift/drawer history (kas, selisih, tutup kas)?",
  } as const,
  need_wallets: {
    type: "boolean",
    instructions:
      "Does answering this require wallet balances or cash movements (dompet, uang masuk/keluar)?",
  } as const,
  need_sales_trend: {
    type: "boolean",
    instructions:
      "Does answering this require sales patterns over time — busiest or quietest hours, comparison across weekdays, or day-by-day trends?",
  } as const,
  need_category_sales: {
    type: "boolean",
    instructions:
      "Does answering this require sales grouped by product category — which category earns the most or least?",
  } as const,
  need_expenses: {
    type: "boolean",
    instructions:
      "Does answering this require recorded business expenses or spending (pengeluaran, kas keluar, biaya)?",
  } as const,
  need_recipes: {
    type: "boolean",
    instructions:
      "Does answering this require saved cooking recipes or batch plans (what ingredients a recipe needs, what a recipe contains)?",
  } as const,
  need_product_sales: {
    type: "boolean",
    instructions:
      "Does answering this require sales numbers for ONE specific named product (its quantity sold or revenue), rather than totals or rankings?",
  } as const,
  period: {
    type: "choice",
    instructions:
      "What time range does the question refer to? Default to today when unclear.",
    criteria: {
      today: "The current day",
      yesterday: "The day before today",
      this_week: "The current calendar week",
      last_week: "The previous calendar week",
      this_month: "The current calendar month",
      last_month: "The previous calendar month",
      all_time: "No specific range is implied",
    },
  } as const,
  sufficient: {
    type: "boolean",
    instructions:
      "Do the fetched results, or the prior conversation context, already contain what is needed to answer the question? Business facts in the conversation (stock levels, sales numbers, prices) may be OUTDATED — they establish what is being discussed, but never count as current data: if the question asks about current values, the fetched results must contain them. With no fetched results, only non-numeric questions can be sufficient.",
  } as const,
  clear_intent: {
    type: "boolean",
    instructions:
      "Is the question clear and specific enough to decide which data is needed? Vague conversation, greetings, or questions about nothing measurable are not clear. Use the conversation context to resolve follow-up references.",
  } as const,
} as const;

export type RouterQuestionId = keyof typeof ROUTER_QUESTIONS;

/**
 * One router instance, reused across requests and rounds. Each `decide()`
 * call sends the state (question + accumulated tool results) once.
 */
export const routerClassifier = new Classifier({
  id: "pos-router",
  model: createSubqSnap(),
  questions: ROUTER_QUESTIONS,
});
