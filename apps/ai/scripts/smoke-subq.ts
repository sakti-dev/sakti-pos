/**
 * Live smoke test for the SubQ snap adapter (task 3.1 verification).
 * Requires SUBQ_API_KEY — reads apps/ai/.dev.vars. Run manually:
 *   bun run scripts/smoke-subq.ts
 * Not part of the automated suite (needs network).
 */
import { readFileSync } from "node:fs";
import { Classifier } from "@mastra/core/classifier";
import { createSubqSnap } from "../src/decision/subq-adapter";

for (const line of readFileSync(
  new URL("../.dev.vars", import.meta.url).pathname,
  "utf8"
).split("\n")) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) {
    continue;
  }
  const eq = trimmed.indexOf("=");
  if (eq > 0) {
    process.env[trimmed.slice(0, eq)] = trimmed.slice(eq + 1);
  }
}

async function main() {
  const router = new Classifier({
    id: "smoke-router",
    model: createSubqSnap(),
    questions: {
      need_sales_summary: {
        type: "boolean",
        instructions:
          "Does answering this require order totals or revenue data?",
      },
      need_top_products: {
        type: "boolean",
        instructions: "Does answering this require per-product sales ranking?",
      },
      period: {
        type: "choice",
        instructions: "What time range does the question refer to?",
        criteria: {
          today: "The current day",
          yesterday: "The day before today",
          this_week: "The current calendar week",
          this_month: "The current calendar month",
          all_time: "No specific range",
        },
      },
      sufficient: {
        type: "boolean",
        instructions:
          "Given the state and any data already fetched, is the available data sufficient to answer well?",
      },
    },
  });

  const message = "kena penjualan berapa hari ini?";
  console.log(`--- decide: "${message}" ---`);
  const { answers } = await router.decide({
    state: { question: message, fetched: [] },
  });

  console.log(JSON.stringify(answers, null, 2));

  const checks = {
    "sales-summary-true":
      answers.need_sales_summary.type === "boolean" &&
      answers.need_sales_summary.probability > 0.5,
    "top-products-false":
      answers.need_top_products.type === "boolean" &&
      answers.need_top_products.probability < 0.5,
    "period-today":
      answers.period.type === "choice" && answers.period.choice === "today",
    "insufficient-round-1":
      answers.sufficient.type === "boolean" &&
      answers.sufficient.probability < 0.5,
  };
  let failed = false;
  for (const [name, ok] of Object.entries(checks)) {
    console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
    if (!ok) {
      failed = true;
    }
  }
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error(
    "SMOKE FAILED:",
    error instanceof Error ? error.message : error
  );
  process.exit(1);
});
