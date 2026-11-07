/**
 * Follow-up/staleness eval (bun run scripts/eval-followup.ts): runs
 * FOLLOWUP_EVAL_CASES through the real router snap with the same state
 * shape the route builds (question + conversation + empty fetched/data
 * on round 1). One snap call per case. Exits non-zero on any
 * misclassification.
 */
import { readFileSync } from "node:fs";
import {
  type RouterQuestionId,
  routerClassifier,
} from "../src/decision/router";
import type { RouterAnswers } from "../src/decision/router-log";
import { boolProbability, choiceKey } from "../src/decision/router-log";
import { setSubqRuntimeApiKey } from "../src/decision/subq-adapter";
import { FOLLOWUP_EVAL_CASES } from "../src/evals/dataset";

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

const TOOL_BY_FLAG: Record<string, string> = {
  need_sales_summary: "sales_summary",
  need_top_products: "top_products",
  need_low_stock: "low_stock",
  need_shift_cash: "shift_cash_history",
  need_wallets: "wallet_balances",
};

let failures = 0;
for (const ca of FOLLOWUP_EVAL_CASES) {
  const result = await routerClassifier.decide({
    state: [
      {
        type: "json",
        value: JSON.parse(
          JSON.stringify({
            question: ca.question,
            conversation: ca.conversation,
            fetched: [],
            data: {},
          })
        ),
      },
    ],
  });
  const answers = result.answers as Record<
    RouterQuestionId,
    RouterAnswers[RouterQuestionId]
  >;
  const sufficient = boolProbability(answers.sufficient);
  const clear = boolProbability(answers.clear_intent);
  const wantedTools = (
    Object.keys(TOOL_BY_FLAG) as Array<keyof typeof TOOL_BY_FLAG>
  )
    .filter((flag) => boolProbability(answers[flag]) >= 0.6)
    .map((flag) => TOOL_BY_FLAG[flag]);
  const period = choiceKey(answers.period);

  let pass: boolean;
  if (ca.expect.sufficientRound1) {
    // Execute-then-stop: tool flags alongside sufficient still exit in
    // round 1 — only the sufficient verdict is asserted.
    pass = sufficient >= 0.6;
  } else {
    const expected = ca.expect.tools ?? [];
    pass = sufficient < 0.6 && expected.every((t) => wantedTools.includes(t));
  }
  if (!pass) {
    failures++;
  }
  console.log(
    `${pass ? "PASS" : "FAIL"} ${ca.id.padEnd(26)} sufficient=${sufficient.toFixed(2)} clear=${clear.toFixed(2)} tools=[${wantedTools.join(",")}] period=${period}`
  );
}
console.log(
  `\n${FOLLOWUP_EVAL_CASES.length - failures}/${FOLLOWUP_EVAL_CASES.length} follow-up cases passed`
);
process.exit(failures > 0 ? 1 : 0);
