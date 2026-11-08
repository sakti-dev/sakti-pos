import { describe, expect, test, vi } from "vitest";
import type { Experimental_DecisionModelV4 as DecisionModelV4 } from "@ai-sdk/provider";
import { ROUTER_QUESTIONS } from "../router";

/** Minimal decision-model stub returning scripted answers. */
function stubModel(answers: Record<string, unknown>): DecisionModelV4 {
  return {
    specificationVersion: "v4",
    provider: "stub.decision",
    modelId: "stub",
    supportedQuestionTypes: ["choice", "score", "boolean"],
    doDecide: vi.fn().mockResolvedValue({ answers, warnings: [] }),
  };
}

const BOOL_TRUE = { type: "boolean", probability: 0.9 } as const;
const BOOL_FALSE = { type: "boolean", probability: 0.1 } as const;
const PERIOD_TODAY = { type: "choice", choice: "today" } as const;

const FULL_ROUND_1 = {
  need_sales_summary: BOOL_TRUE,
  need_top_products: BOOL_FALSE,
  need_low_stock: BOOL_FALSE,
  need_shift_cash: BOOL_FALSE,
  need_wallets: BOOL_FALSE,
  need_sales_trend: { type: "boolean", probability: 0.05 },
  need_category_sales: { type: "boolean", probability: 0.05 },
  need_expenses: { type: "boolean", probability: 0.05 },
  need_recipes: { type: "boolean", probability: 0.05 },
  need_product_sales: { type: "boolean", probability: 0.05 },
  period: PERIOD_TODAY,
  sufficient: BOOL_FALSE,
  clear_intent: BOOL_TRUE,
};

function callStub(answers: Record<string, unknown>) {
  const stub = stubModel(answers);
  return stub.doDecide({
    state: [{ type: "json", value: { question: "test", fetched: [] } }],
    questions: ROUTER_QUESTIONS,
  });
}

describe("router classifier question set", () => {
  test("has all tool booleans, period choice, sufficient", () => {
    const ids = Object.keys(ROUTER_QUESTIONS);
    for (const tool of [
      "need_sales_summary",
      "need_top_products",
      "need_low_stock",
      "need_shift_cash",
      "need_wallets",
    ]) {
      expect(ids).toContain(tool);
      expect(ROUTER_QUESTIONS[tool as keyof typeof ROUTER_QUESTIONS].type).toBe(
        "boolean"
      );
    }
    expect(ROUTER_QUESTIONS.period.type).toBe("choice");
    expect(ROUTER_QUESTIONS.sufficient.type).toBe("boolean");
  });

  test("a full round-1 answer set maps 1:1 onto the question ids", async () => {
    const result = await callStub(FULL_ROUND_1);
    expect(Object.keys(result.answers).sort()).toEqual(
      Object.keys(ROUTER_QUESTIONS).sort()
    );
    expect(result.answers.period).toEqual(PERIOD_TODAY);
    expect(result.answers.need_sales_summary).toEqual(BOOL_TRUE);
  });

  test("refusal answers keep the one-answer-per-question contract", async () => {
    const result = await callStub({
      ...FULL_ROUND_1,
      need_sales_summary: { type: "refusal" },
    });
    expect(result.answers.need_sales_summary).toEqual({ type: "refusal" });
    // Other questions keep their answers.
    expect(result.answers.period).toEqual(PERIOD_TODAY);
  });
});
