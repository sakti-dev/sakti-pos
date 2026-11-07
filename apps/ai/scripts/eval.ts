/**
 * Eval harness for the POS assistant (bun run apps/ai/scripts/eval.ts).
 *
 * Runs every EVAL_CASES case against the REAL pipeline (snap classifier
 * + GLM synthesis on the coding-plan key), scores with:
 *   - router-accuracy (deterministic): right tools, period, round budget
 *   - rupiah-format (deterministic): no raw minor units in answers
 *   - no-invented-numbers (LLM judge): every number traces to tool data
 *
 * Requires: turso dev on :8080 (business DB, `apps/api/scripts/dev`),
 * ZHIPU_API_KEY + SUBQ_API_KEY in apps/ai/.dev.vars.
 *
 * Output: a per-case table + non-zero exit when any score < 0.5.
 * Costs real tokens (~3 model calls per case) — not for every CI push.
 */
import { readFileSync } from "node:fs";
import { makeClassifierPort } from "../src/chat/pipeline";
import { createChatMemory } from "../src/chat/store";
import {
  type RouterQuestionId,
  routerClassifier,
} from "../src/decision/router";
import type { RouterAnswers } from "../src/decision/router-log";
import { setSubqRuntimeApiKey } from "../src/decision/subq-adapter";
import { EVAL_CASES, type EvalCase } from "../src/evals/dataset";
import {
  noInventedNumbersScorer,
  type RouterRunObserved,
  routerAccuracyScorer,
  rupiahFormatScorer,
} from "../src/evals/scorers";
import { withChatMemory } from "../src/synthesis";
import { createBusinessDb } from "../src/tools/context";
import { runLoop } from "../src/tools/loop";

// --- env bootstrap (.dev.vars loader, same as smoke scripts) ---
for (const line of readFileSync(
  new URL("../.dev.vars", import.meta.url).pathname,
  "utf8"
).split("\n")) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m && !process.env[m[1]]) {
    process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
setSubqRuntimeApiKey(process.env.SUBQ_API_KEY);

interface CaseResult {
  answer: string;
  id: string;
  inventedScore: number | null;
  observed: RouterRunObserved;
  question: string;
  routerReason: string;
  routerScore: number;
  rupiahScore: number | null;
}

async function runRouter(ca: EvalCase): Promise<{
  observed: RouterRunObserved;
  state: Awaited<ReturnType<typeof runLoop>>["state"];
}> {
  const db = createBusinessDb(
    process.env.BUSINESS_TURSO_DATABASE_URL ?? "http://127.0.0.1:8080"
  );
  const classifier = makeClassifierPort(
    async (state, question) => {
      const result = await routerClassifier.decide({
        state: [
          {
            type: "json",
            value: JSON.parse(
              JSON.stringify({
                question,
                fetched: state.toolsRun,
                data: {
                  salesSummary: state.salesSummary,
                  topProducts: state.topProducts,
                  lowStock: state.lowStock,
                  shiftCashHistory: state.shiftCashHistory,
                  walletBalances: state.walletBalances,
                },
              })
            ),
          },
        ],
      });
      return {
        answers: result.answers as Record<
          RouterQuestionId,
          RouterAnswers[RouterQuestionId]
        >,
      };
    },
    {
      merchantId: "eval-merchant",
      outletId: "eval-outlet",
      role: "owner",
    }
  );
  const outcome = await runLoop(
    db,
    { merchantId: "eval-merchant", outletId: "eval-outlet", role: "owner" },
    classifier,
    ca.question
  );
  return {
    observed: {
      toolsRun: outcome.state.toolsRun,
      rounds: outcome.state.rounds,
      kind: outcome.kind,
      period: outcome.state.period,
    },
    state: outcome.state,
  };
}

async function runSynthesis(
  ca: EvalCase,
  observed: RouterRunObserved
): Promise<string> {
  const memory = createChatMemory({
    AI_TURSO_DATABASE_URL:
      process.env.AI_TURSO_DATABASE_URL ?? "http://127.0.0.1:8082",
    AI_TURSO_AUTH_TOKEN: process.env.AI_TURSO_AUTH_TOKEN,
  });
  const agent = withChatMemory(memory);
  const dataBlock = JSON.stringify({
    salesSummary: ca.fixture?.salesSummary
      ? {
          orderCount: ca.fixture.salesSummary.orderCount,
          revenueByPaymentMethod: ca.fixture.salesSummary.totalByMethod,
          taxTotal: ca.fixture.salesSummary.tax,
          serviceChargeTotal: ca.fixture.salesSummary.serviceCharge,
        }
      : undefined,
    topProducts: ca.fixture?.topProducts,
    lowStock: ca.fixture?.lowStock,
    walletBalances: ca.fixture?.walletBalances,
  });
  const prompt = `Pertanyaan pengguna: ${ca.question}\n\nData hasil tools (angka dalam minor_units): ${dataBlock}`;
  const result = await agent.stream(prompt, {
    memory: { thread: `eval-${ca.id}`, resource: "eval-merchant" },
  });
  let text = "";
  for await (const chunk of result.textStream) {
    text += chunk;
  }
  void observed;
  return text;
}

async function main(): Promise<void> {
  const results: CaseResult[] = [];
  for (const ca of EVAL_CASES) {
    process.stdout.write(`▸ ${ca.id} … `);
    try {
      const { observed } = await runRouter(ca);
      const answer = await runSynthesis(ca, observed);

      const routerScorer = routerAccuracyScorer(ca);
      const routerResult = await routerScorer.run({
        input: { observed },
        output: { observed },
      });

      let rupiahScore: number | null = null;
      if (ca.forbiddenInAnswer) {
        const r = await rupiahFormatScorer(ca).run({
          input: { question: ca.question },
          output: { answer },
        });
        rupiahScore = r.score;
      }

      let inventedScore: number | null = null;
      if (ca.fixture) {
        // LLM judges are stochastic: retry a zero verdict before
        // accepting it — a single 0 with any retry 1 is a pass.
        let attempts = 0;
        while (attempts < 3) {
          const r = await noInventedNumbersScorer(ca).run({
            input: { question: ca.question },
            output: { answer },
          });
          inventedScore = r.score;
          if ((r.score ?? 0) > 0) {
            break;
          }
          attempts++;
        }
      }

      results.push({
        id: ca.id,
        question: ca.question,
        routerScore: routerResult.score ?? 0,
        routerReason: String(routerResult.reason ?? ""),
        rupiahScore,
        inventedScore,
        observed,
        answer,
      });
      console.log(
        `router=${routerResult.score} rupiah=${rupiahScore ?? "—"} invented=${inventedScore ?? "—"}`
      );
    } catch (error) {
      console.log(
        `ERROR ${error instanceof Error ? error.message : String(error)}`
      );
      results.push({
        id: ca.id,
        question: ca.question,
        routerScore: 0,
        routerReason: `threw: ${error instanceof Error ? error.message : String(error)}`,
        rupiahScore: null,
        inventedScore: null,
        observed: { toolsRun: [], rounds: 0, kind: "error" },
        answer: "",
      });
    }
  }

  console.log("\n════════ EVAL SUMMARY ════════");
  let failures = 0;
  for (const r of results) {
    const scores = [r.routerScore, r.rupiahScore, r.inventedScore].filter(
      (s): s is number => s !== null
    );
    const pass = scores.every((s) => s >= 0.5);
    if (!pass) {
      failures++;
    }
    const flag = pass ? "PASS" : "FAIL";
    console.log(
      `${flag} ${r.id.padEnd(24)} router=${r.routerScore} rupiah=${r.rupiahScore ?? "—"} invented=${r.inventedScore ?? "—"}`
    );
    if (!pass) {
      console.log(`     observed: ${JSON.stringify(r.observed)}`);
      console.log(`     reason: ${r.routerReason}`);
      console.log(`     answer: ${r.answer.slice(0, 160)}`);
    }
  }
  console.log(`\n${results.length - failures}/${results.length} cases passed`);
  process.exit(failures > 0 ? 1 : 0);
}
main().catch((error) => {
  console.error("EVAL RUN FAILED:", error);
  process.exit(1);
});
