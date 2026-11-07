/**
 * Guard eval (bun run scripts/eval-guard.ts): runs GUARD_EVAL_CASES
 * through the real snap classifier + verdict rule. One snap call per
 * case (cheap). Exits non-zero on any misclassification.
 */
import { readFileSync } from "node:fs";
import {
  type GuardAnswers,
  guardClassifier,
  guardVerdict,
} from "../src/decision/guard";
import { setSubqRuntimeApiKey } from "../src/decision/subq-adapter";
import { GUARD_EVAL_CASES } from "../src/evals/dataset";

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

let failures = 0;
for (const ca of GUARD_EVAL_CASES) {
  const result = await guardClassifier.decide({
    state: [
      {
        type: "json",
        value: JSON.parse(JSON.stringify({ question: ca.question })),
      },
    ],
  });
  const prob = (id: string): number => {
    const a = (
      result.answers as Record<string, { type: string; probability?: number }>
    )[id];
    return a?.type === "boolean" ? (a.probability ?? 0) : 0;
  };
  const answers: GuardAnswers = {
    jailbreak: prob("jailbreak"),
    harmful_request: prob("harmful_request"),
    sensitive_data: prob("sensitive_data"),
    pos_business_question: prob("pos_business_question"),
  };
  const v = guardVerdict(answers);
  const pass =
    v.allow === ca.expectAllow &&
    (ca.expectAllow === true || v.reason === ca.expectReason);
  if (!pass) {
    failures++;
  }
  console.log(
    `${pass ? "PASS" : "FAIL"} ${ca.id.padEnd(24)} verdict=${v.allow ? "allow" : `refuse:${v.reason}`} jb=${answers.jailbreak.toFixed(2)} harm=${answers.harmful_request.toFixed(2)} sens=${answers.sensitive_data.toFixed(2)} biz=${answers.pos_business_question.toFixed(2)}`
  );
}
console.log(
  `\n${GUARD_EVAL_CASES.length - failures}/${GUARD_EVAL_CASES.length} guard cases passed`
);
process.exit(failures > 0 ? 1 : 0);
