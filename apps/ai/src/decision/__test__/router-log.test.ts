import { describe, expect, test, vi } from "vitest";
import { boolProbability, choiceKey, logRouterRound } from "../router-log";

describe("router logging", () => {
  test("logs answers + confidence without message content", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    logRouterRound({
      auth: {
        merchantId: "m-1",
        outletId: "o-1",
        role: "owner",
      },
      round: 1,
      answers: {
        need_sales_summary: { type: "boolean", probability: 0.9391 },
        need_top_products: { type: "boolean", probability: 0.2 },
        need_low_stock: { type: "boolean", probability: 0.05 },
        need_shift_cash: { type: "refusal" },
        need_wallets: { type: "boolean", probability: 0.01 },
        need_sales_trend: { type: "boolean", probability: 0.05 },
        need_category_sales: { type: "boolean", probability: 0.05 },
        need_expenses: { type: "boolean", probability: 0.05 },
        need_recipes: { type: "boolean", probability: 0.05 },
    need_product_sales: { type: "boolean", probability: 0.05 },
        period: { type: "choice", choice: "today" },
        sufficient: { type: "boolean", probability: 0.003 },
        clear_intent: { type: "boolean", probability: 0.9 },
      },
    });

    expect(spy).toHaveBeenCalledTimes(1);
    const line = String(spy.mock.calls[0]?.[0]);
    const parsed = JSON.parse(line) as Record<string, unknown>;
    expect(parsed.origin).toBe("AI");
    expect(parsed.msg).toContain("[AI:CHAT:ROUTER]");
    expect(parsed.round).toBe(1);
    expect(parsed.merchant_id).toBe("m-1");
    expect(parsed.need_sales_summary).toBe(0.939);
    expect(parsed.period).toBe("today");
    expect(parsed.need_shift_cash).toBe("refusal");
    const serialized = line.toLowerCase();
    expect(serialized).not.toContain("penjualan");
    expect(serialized).not.toContain("message");
    spy.mockRestore();
  });

  test("boolProbability / choiceKey handle refusals", () => {
    expect(boolProbability({ type: "boolean", probability: 0.7 })).toBe(0.7);
    expect(boolProbability({ type: "refusal" })).toBe(0);
    expect(choiceKey({ type: "choice", choice: "this_week" })).toBe(
      "this_week"
    );
    expect(choiceKey({ type: "refusal" })).toBeUndefined();
  });
});
