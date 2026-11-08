import { describe, expect, test } from "vitest";
import type { RouterAnswers } from "../../decision/router-log";
import type { ClassifierPort, LoopOutcome } from "../loop";
import { runLoop } from "../loop";

const T = { type: "boolean", probability: 0.95 } as const;
const F = { type: "boolean", probability: 0.05 } as const;
const TODAY = { type: "choice", choice: "today" } as const;

function answers(overrides: Partial<RouterAnswers>): RouterAnswers {
  return {
    need_sales_summary: F,
    need_top_products: F,
    need_low_stock: F,
    need_shift_cash: F,
    need_wallets: F,
    need_sales_trend: { type: "boolean", probability: 0.05 },
    need_category_sales: { type: "boolean", probability: 0.05 },
    need_expenses: { type: "boolean", probability: 0.05 },
    need_recipes: { type: "boolean", probability: 0.05 },
    need_product_sales: { type: "boolean", probability: 0.05 },
    period: TODAY,
    sufficient: T,
    clear_intent: T,
    ...overrides,
  };
}

function scriptedClassifier(
  rounds: Array<{ answers: RouterAnswers; minConfidence?: number }>
): ClassifierPort & { calls: number } {
  let i = 0;
  return {
    calls: 0,
    async decide() {
      const r = rounds[Math.min(i, rounds.length - 1)];
      i++;
      this.calls = i;
      return { answers: r.answers, minConfidence: r.minConfidence ?? 0.9 };
    },
  };
}

const CTX = { merchantId: "m-1", role: "owner" as const };

// db is unused by the stub-free tools? The tools DO run against a db —
// for loop tests we use a memory drizzle with an empty schema so queries
// return empty (empty-result-is-data). Use :memory: client without tables.
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { createEmptyBusinessTables } from "./fixture";

async function emptyDb() {
  const client = createClient({ url: ":memory:" });
  await createEmptyBusinessTables(client);
  return drizzle(client, { schema: {} as never }) as never;
}

describe("classify→execute→sufficiency loop", () => {
  test("single-round: one flag, then sufficient", async () => {
    const db = await emptyDb();
    const classifier = scriptedClassifier([
      {
        answers: answers({
          need_sales_summary: T,
          need_wallets: T,
          sufficient: T,
        }),
      },
    ]);
    const outcome = await runLoop(db, CTX, classifier, "q");
    expect(outcome.kind).toBe("sufficient");
    expect(classifier.calls).toBe(1);
    if (outcome.kind === "sufficient") {
      expect(outcome.state.toolsRun.sort()).toEqual([
        "sales_summary",
        "wallet_balances",
      ]);
      expect(outcome.state.period).toBe("today");
    }
  });

  test("two-round chain: sales → then top_products → sufficient", async () => {
    const db = await emptyDb();
    const classifier = scriptedClassifier([
      { answers: answers({ need_sales_summary: T, sufficient: F }) },
      { answers: answers({ need_top_products: T, sufficient: T }) },
    ]);
    const outcome = await runLoop(db, CTX, classifier, "q");
    expect(outcome.kind).toBe("sufficient");
    expect(classifier.calls).toBe(2);
    if (outcome.kind === "sufficient") {
      expect(outcome.state.toolsRun).toEqual(["sales_summary", "top_products"]);
      expect(outcome.state.rounds).toBe(2);
    }
  });

  test("cap exit: never sufficient → cap-exceeded with partial data", async () => {
    const db = await emptyDb();
    const classifier = scriptedClassifier([
      { answers: answers({ need_sales_summary: T, sufficient: F }) },
      { answers: answers({ need_low_stock: T, sufficient: F }) },
      { answers: answers({ need_wallets: T, sufficient: F }) },
      { answers: answers({ need_sales_summary: T, sufficient: F }) },
    ]);
    const outcome = await runLoop(db, CTX, classifier, "q");
    expect(outcome.kind).toBe("cap-exceeded");
    if (outcome.kind === "cap-exceeded") {
      // Rounds 1-3 each ran their new tool; the 4th want is ignored.
      expect(outcome.state.toolsRun.length).toBe(3);
      expect(outcome.state.salesSummary).toBeDefined();
      expect(outcome.state.lowStock).toBeDefined();
      expect(outcome.state.walletBalances).toEqual([]);
    }
  });

  test("oscillation: repeats same empty-pending profile → kill early", async () => {
    const db = await emptyDb();
    const classifier = scriptedClassifier([
      { answers: answers({ need_sales_summary: T, sufficient: F }) },
      // round 2: no new tools wanted, not sufficient
      { answers: answers({ sufficient: F }) },
      // round 3 would repeat the same profile
      { answers: answers({ sufficient: F }) },
    ]);
    const outcome = await runLoop(db, CTX, classifier, "q");
    expect(outcome.kind).toBe("oscillation");
    expect(classifier.calls).toBe(3);
    if (outcome.kind === "oscillation") {
      expect(outcome.state.toolsRun).toEqual(["sales_summary"]);
    }
  });

  test("round-1 low minConfidence no longer triggers a fallback (floor retired)", async () => {
    // GLM-driven: the floor was a proactive-loop guard. Now a low
    // minConfidence is ignored — the flagged tools still run and the
    // empty result is honest data.
    const db = await emptyDb();
    const classifier = scriptedClassifier([
      {
        answers: answers({ need_sales_summary: T, sufficient: F }),
        minConfidence: 0.3,
      },
      {
        answers: answers({ need_sales_summary: F, sufficient: F }),
        minConfidence: 0.3,
      },
    ]);
    const outcome = await runLoop(db, CTX, classifier, "q");
    expect(outcome.kind).toBe("oscillation");
    expect(outcome.state.toolsRun).toEqual(["sales_summary"]);
  });

  test("already-run tools are not re-run across rounds", async () => {
    const db = await emptyDb();
    const classifier = scriptedClassifier([
      { answers: answers({ need_sales_summary: T, sufficient: F }) },
      {
        answers: answers({
          need_sales_summary: T,
          need_low_stock: T,
          sufficient: T,
        }),
      },
    ]);
    const outcome = await runLoop(db, CTX, classifier, "q");
    expect(outcome.kind).toBe("sufficient");
    if (outcome.kind === "sufficient") {
      expect(outcome.state.toolsRun).toEqual(["sales_summary", "low_stock"]);
    }
  });

  test("empty results are data, not errors (empty db)", async () => {
    const db = await emptyDb();
    const classifier = scriptedClassifier([
      { answers: answers({ need_sales_summary: T, sufficient: T }) },
    ]);
    const outcome: LoopOutcome = await runLoop(db, CTX, classifier, "q");
    if (outcome.kind === "sufficient") {
      expect(outcome.state.salesSummary?.orderCount).toBe(0);
    }
  });
});
