/**
 * Request-quality eval (bun run scripts/eval-request.ts) — the D3 v2
 * gate: for each owner-style prompt, GLM (with the request_data tool)
 * must produce a distilled request that snap classifies into the
 * EXPECTED tool flags. Catches: lazy requests (GLM passing the raw
 * message verbatim), wrong-metric requests, skipped tool calls when
 * data is clearly needed.
 *
 * Requires turso dev on :8080/:8082 + keys in .dev.vars. ~2 model
 * calls per case. Exits non-zero on any misrouting.
 */
import { readFileSync } from "node:fs";
import { type ChatEnv, createChatMemory } from "../src/chat/store";
import { setSubqRuntimeApiKey } from "../src/decision/subq-adapter";
import { withChatMemory } from "../src/synthesis";
import { createBusinessDb } from "../src/tools/context";
import { createRequestDataTool } from "../src/tools/request-data-tool";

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

interface RequestCase {
  /** When true, ANY of expectFlags satisfies (ambiguous prompts with
   * multiple valid readings). Still requires a self-contained request. */
  expectAnyOf?: boolean;
  /** Tool flags snap MUST set on GLM's distilled request. */
  expectFlags: string[];
  /** GLM must NOT call the tool (conversational turn). */
  expectNoCall?: boolean;
  /** Prior conversation turns, oldest first. */
  history: Array<{ role: "user" | "assistant"; text: string }>;
  id: string;
  question: string;
}

const CASES: RequestCase[] = [
  {
    id: "rq-direct-sales",
    history: [],
    question: "penjualan hari ini berapa?",
    expectFlags: ["need_sales_summary"],
  },
  {
    id: "rq-followup-product",
    history: [
      { role: "user", text: "produk ayam bawang putih ada stok?" },
      {
        role: "assistant",
        text: "Stok Ayam Bawang Putih saat ini 25 pack, di atas threshold 10.",
      },
    ],
    question: "gimana menurutmu penjualan produk ayam bawang putih?",
    // GLM may read this as the product's own numbers OR its ranking —
    // both valid. The invariant: the distilled request is self-contained
    // (product name resolved) and snap flags a sales-related tool.
    expectFlags: ["need_sales_summary", "need_top_products"],
    expectAnyOf: true,
  },
  {
    id: "rq-greeting-nocall",
    history: [],
    question: "halo, kamu bisa apa aja?",
    expectFlags: [],
    expectNoCall: true,
  },
  {
    id: "rq-stock",
    history: [],
    question: "stock yang mau habis apa aja?",
    expectFlags: ["need_low_stock"],
  },
  {
    id: "rq-wallet",
    history: [],
    question: "isi dompet sekarang ada berapa?",
    expectFlags: ["need_wallets"],
  },
  {
    id: "rq-recipes",
    history: [],
    question: "resep ayam bawang putih itu isinya bahan apa aja?",
    // Saved batch-plan data, NOT sales numbers — the recipes tool.
    expectFlags: ["need_recipes"],
  },
];

const TOOL_FLAGS = [
  "need_sales_summary",
  "need_top_products",
  "need_low_stock",
  "need_shift_cash",
  "need_wallets",
  "need_recipes",
] as const;

async function main(): Promise<void> {
  const memory = createChatMemory({
    AI_TURSO_DATABASE_URL:
      process.env.AI_TURSO_DATABASE_URL ?? "http://127.0.0.1:8082",
    AI_TURSO_AUTH_TOKEN: process.env.AI_TURSO_AUTH_TOKEN,
  } satisfies ChatEnv);
  const db = createBusinessDb(
    process.env.BUSINESS_TURSO_DATABASE_URL ?? "http://127.0.0.1:8080"
  );

  let failures = 0;
  for (const ca of CASES) {
    // Per-case deps: the cap must reset per case (each case = one turn).
    const requests: string[] = [];
    const deps = {
      db,
      ctx: {
        merchantId: "eval-merchant",
        outletId: "eval-outlet",
        role: "owner" as const,
      },
      classifier: {
        async decide(state: unknown, question: string) {
          requests.push(question);
          void state;
          // Real snap call:
          const { routerClassifier } = await import("../src/decision/router");
          const result = await routerClassifier.decide({
            state: [
              {
                type: "json" as const,
                value: {
                  question,
                  fetched: [],
                  data: {},
                },
              },
            ],
          });
          return result as never;
        },
      },
      history: {
        messages: [...ca.history]
          .reverse()
          .map((t) => ({ role: t.role, text: t.text })),
      },
      now: new Date(),
      calls: 0,
    };
    const tool = createRequestDataTool(deps as never);

    // Capture the tool-call input from the stream.
    const agent = withChatMemory(memory, { request_data: tool });
    let toolInput: string | undefined;
    let toolCalls = 0;
    // Unique thread per RUN: evals must be state-isolated — a reused
    // thread lets GLM's memory "remember" prior runs' tool results and
    // legitimately skip calls, which reads as a false failure here.
    const threadId = `eval-req-${ca.id}-${Date.now()}`;
    const result = await agent.stream(ca.question, {
      memory: { thread: threadId, resource: "eval-merchant" },
    });
    let answer = "";
    for await (const chunk of result.fullStream) {
      if (chunk.type === "tool-call") {
        toolCalls++;
        const args = chunk.payload?.args as { request?: string } | undefined;
        if (args?.request) {
          toolInput = args.request;
        }
      } else if (chunk.type === "text-delta") {
        answer += chunk.payload.text;
      }
    }

    if (ca.expectNoCall) {
      const pass = toolCalls === 0;
      if (!pass) {
        failures++;
      }
      console.log(
        `${pass ? "PASS" : "FAIL"} ${ca.id.padEnd(22)} calls=${toolCalls} | ${answer.slice(0, 60)}`
      );
      continue;
    }

    if (toolCalls === 0 || !toolInput) {
      failures++;
      console.log(
        `FAIL ${ca.id.padEnd(22)} expected a request_data call, got ${toolCalls} | answer: ${answer.slice(0, 80)}`
      );
      continue;
    }

    // Classify GLM's distilled request with real snap.
    const { routerClassifier } = await import("../src/decision/router");
    const verdict = await routerClassifier.decide({
      state: [
        {
          type: "json" as const,
          value: { question: toolInput, fetched: [], data: {} },
        },
      ],
    });
    const answers = verdict.answers as Record<
      string,
      { type: string; probability?: number }
    >;
    const flagged = TOOL_FLAGS.filter(
      (f) => (answers[f]?.probability ?? 0) >= 0.6
    );
    const flaggedS = flagged as string[];
    const missing = ca.expectFlags.filter((f) => !flaggedS.includes(f));
    const pass =
      "expectAnyOf" in ca && ca.expectAnyOf
        ? flaggedS.some((f) => ca.expectFlags.includes(f))
        : missing.length === 0;
    const selfContained = ca.id.includes("product")
      ? toolInput.toLowerCase().includes("ayam bawang putih")
      : true;
    const overall = pass && selfContained;
    if (!pass) {
      failures++;
    }
    console.log(
      `${overall ? "PASS" : "FAIL"} ${ca.id.padEnd(22)} flags=[${flagged.join(",")}] | request: "${(toolInput ?? "").slice(0, 70)}"`
    );
  }

  console.log(
    `\n${CASES.length - failures}/${CASES.length} request cases passed`
  );
  process.exit(failures > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error("EVAL FAILED:", error);
  process.exit(1);
});
