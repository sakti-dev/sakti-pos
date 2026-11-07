import { createScorer } from "@mastra/core/evals";
import { z } from "zod";
import type { EvalCase } from "./dataset";

/** Build the tool-state JSON block exactly as the route feeds synthesis. */
export function fixtureDataBlock(ca: EvalCase): string {
  return JSON.stringify({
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
}

/**
 * rupiah-format (deterministic): no ground-truth minor-unit integer may
 * leak raw into the answer. Free — no model call.
 */
export function rupiahFormatScorer(ca: EvalCase) {
  return createScorer<{ question: string }, { answer: string }>({
    id: `rupiah-format:${ca.id}`,
    description: "No raw minor_units integers leak into the answer",
  })
    .generateScore(({ run }) => {
      const answer = run.output.answer;
      let score = 1;
      for (const bad of ca.forbiddenInAnswer ?? []) {
        if (answer.includes(bad)) {
          score = 0;
        }
      }
      return score;
    })
    .generateReason(({ run, results }) => {
      const leaked = (ca.forbiddenInAnswer ?? []).filter((b) =>
        run.output.answer.includes(b)
      );
      if (leaked.length > 0) {
        return `Raw minor units leaked: ${leaked.join(", ")}`;
      }
      return results.generateScoreStepResult === 1
        ? "No raw minor units leaked into the answer"
        : "Format check failed";
    });
}

/**
 * no-invented-numbers (LLM judge): every number in the answer must trace
 * to the tool data block. The core safety property (D5).
 */
export function noInventedNumbersScorer(ca: EvalCase) {
  const dataBlock = fixtureDataBlock(ca);
  return createScorer<{ question: string }, { answer: string }>({
    id: `no-invented-numbers:${ca.id}`,
    description: "Every number in the answer traces to the provided tool data",
    judge: {
      model: "zai-coding-plan/glm-5.3-flash",
      instructions:
        "Kamu auditor ketat untuk asisten kasir. Setiap angka dalam jawaban HARUS berasal dari data yang diberikan. Angka Rupiah (contoh: Rp52.800) cocok jika nilainya sama dengan angka minor_units dibagi 100 dengan pemisah ribuan titik. Beri allTraced=false jika ada angka yang tidak bisa dilacak ke data, dan list angkanya.",
    },
  })
    .analyze({
      description: "Audit every number in the answer against the tool data",
      outputSchema: z.object({
        allTraced: z.boolean(),
        invented: z.array(z.string()),
      }),
      createPrompt: ({ run }) => `
Data dari tools (angka minor_units, 1 Rupiah = 100 minor_units):
${dataBlock}

Pertanyaan: ${run.input?.question ?? ""}

Jawaban asisten:
${run.output.answer}

Audit SETIAP angka dalam jawaban. List angka yang tidak berasal dari data.
`,
    })
    .generateScore(({ results }) => {
      const audit = results.analyzeStepResult as {
        allTraced: boolean;
        invented: string[];
      };
      return audit.allTraced ? 1 : 0;
    });
}

/**
 * router-accuracy (deterministic): the loop must run exactly the
 * expected tools (no forbidden ones), respect the period, and finish
 * within maxRounds — never the fallback path.
 */
export interface RouterRunObserved {
  kind: string;
  period?: string;
  rounds: number;
  toolsRun: string[];
}

export function routerAccuracyScorer(ca: EvalCase) {
  return createScorer<
    { observed: RouterRunObserved },
    { observed: RouterRunObserved }
  >({
    id: `router-accuracy:${ca.id}`,
    description: "Loop picks the right tools, period, and finishes in budget",
  })
    .generateScore(({ run }) => {
      const o = run.input?.observed as RouterRunObserved;
      let score = 1;
      // Outcome kind must match the acceptable set (default: sufficient).
      const expectedKind = ca.expectedKind ?? ["sufficient"];
      if (!expectedKind.includes(o.kind as (typeof expectedKind)[number])) {
        score = 0;
      }
      // All expected tools ran.
      for (const tool of ca.expect.tools) {
        if (!o.toolsRun.includes(tool)) {
          score = 0;
        }
      }
      // No forbidden tool ran.
      for (const tool of ca.expect.forbid ?? []) {
        if (o.toolsRun.includes(tool)) {
          score = 0;
        }
      }
      // Round budget respected.
      if (o.rounds > ca.expect.maxRounds) {
        score = 0;
      }
      // Period honored when specified.
      if (ca.expect.period !== undefined && o.period !== ca.expect.period) {
        score = 0;
      }
      return score;
    })
    .generateReason(({ run, results }) => {
      const o = run.input?.observed as RouterRunObserved;
      const why: string[] = [];
      const expectedKind = ca.expectedKind ?? ["sufficient"];
      if (!expectedKind.includes(o.kind as (typeof expectedKind)[number])) {
        why.push(`kind ${o.kind} ≠ expected ${expectedKind.join("|")}`);
      }
      const missing = ca.expect.tools.filter((t) => !o.toolsRun.includes(t));
      if (missing.length > 0) {
        why.push(`missing tools: ${missing.join(", ")}`);
      }
      const extra = (ca.expect.forbid ?? []).filter((t) =>
        o.toolsRun.includes(t)
      );
      if (extra.length > 0) {
        why.push(`forbidden tools ran: ${extra.join(", ")}`);
      }
      if (o.rounds > ca.expect.maxRounds) {
        why.push(`rounds ${o.rounds} > budget ${ca.expect.maxRounds}`);
      }
      if (ca.expect.period !== undefined && o.period !== ca.expect.period) {
        why.push(`period ${o.period} ≠ expected ${ca.expect.period}`);
      }
      return (
        why.join("; ") ||
        (results.generateScoreStepResult === 1
          ? `tools [${o.toolsRun.join(", ")}] in ${o.rounds} round(s), kind=${o.kind}`
          : "unexpected failure")
      );
    });
}
