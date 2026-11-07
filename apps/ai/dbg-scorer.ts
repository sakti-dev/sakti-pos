import { EVAL_CASES } from "./src/evals/dataset";
import { routerAccuracyScorer } from "./src/evals/scorers";

const ca = EVAL_CASES[0];
const s = routerAccuracyScorer(ca);
const res = await s.run({
  input: {
    observed: {
      toolsRun: ["sales_summary"],
      rounds: 1,
      kind: "sufficient",
      period: "today",
    },
  },
  output: {
    observed: {
      toolsRun: ["sales_summary"],
      rounds: 1,
      kind: "sufficient",
      period: "today",
    },
  },
});
console.log(
  "score:",
  res.score,
  "reason:",
  JSON.stringify(res.generateReasonStepResult ?? res.notScorable ?? "")
);
process.exit(0);
