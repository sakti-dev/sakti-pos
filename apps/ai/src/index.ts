import type { ToolsInput } from "@mastra/core/agent";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { type AuthContext, AuthError, authorize } from "./auth";
import {
  type ChatEvent,
  type GuardPort,
  makeClassifierPort,
  runChatPipeline,
  type SynthesisPort,
} from "./chat/pipeline";
import { recentTurns } from "./chat/recent-turns";
import { createChatMemory } from "./chat/store";
import {
  type GuardAnswers,
  type GuardQuestionId,
  guardClassifier,
  guardRefusalText,
  guardVerdict,
} from "./decision/guard";
import { logGuardDecision } from "./decision/guard-log";
import { type RouterQuestionId, routerClassifier } from "./decision/router";
import type { RouterAnswers } from "./decision/router-log";
import { setSubqRuntimeApiKey } from "./decision/subq-adapter";
import { withChatMemory } from "./synthesis";
import {
  createRequestDataTool,
  type RequestDataDeps,
} from "./tools/request-data-tool";

type ImportedJSONValue = Parameters<typeof JSON.stringify>[0];

import { logAiChat, logAiChatError } from "./logger";
import { createBusinessDb } from "./tools/context";

interface Bindings {
  AI_TURSO_AUTH_TOKEN?: string;
  /** "fts5" (local sqld, default) | "turso" (Turso Cloud native FTS). */
  FTS_MODE?: string;
  AI_TURSO_DATABASE_URL: string;
  API_URL: string;
  BUSINESS_TURSO_AUTH_TOKEN?: string;
  BUSINESS_TURSO_DATABASE_URL: string;
  INTERNAL_KEY?: string;
  NODE_ENV: string;
  SUBQ_API_KEY?: string;
  ZHIPU_API_KEY?: string;
}

interface Variables {
  auth: AuthContext;
}

/** Client sends ONLY the new message (OM contract, design D6). */
interface ChatRequestBody {
  message: string;
  threadId: string;
}

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

/**
 * CORS for the POS app origin (task 5.4). The Tauri webview and dev
 * browser send Origin http://localhost:1420 (pos-app dev server) or the
 * tauri://localhost origin; the AI worker runs on :3002 in dev.
 */
const ALLOWED_ORIGINS = new Set([
  "http://localhost:1420",
  "http://127.0.0.1:1420",
  // Android Tauri webview origin (iOS keeps tauri://localhost).
  "http://tauri.localhost",
  "tauri://localhost",
]);

app.use("*", async (c, next) => {
  const origin = c.req.header("Origin");
  if (origin !== undefined && ALLOWED_ORIGINS.has(origin)) {
    c.header("Access-Control-Allow-Origin", origin);
    c.header("Access-Control-Allow-Headers", "Content-Type, Authorization");
    c.header("Access-Control-Allow-Methods", "POST, OPTIONS");
    c.header("Vary", "Origin");
  }
  if (c.req.method === "OPTIONS") {
    return c.body(null, 204);
  }
  await next();
});

app.get("/", (c) => c.text("Sakti POS AI service v1"));

/**
 * Authorize handshake middleware (design D2/D3): every chat request is
 * resolved to {merchantId, outletId, role, staffId} by the API worker
 * before any model code runs. The context is set on `c.var.auth` and is
 * the ONLY tenancy source for tool calls downstream.
 */
export async function authorizeMiddleware(
  request: Request,
  env: Env
): Promise<AuthContext> {
  try {
    const auth = await authorize(request, env);
    logAiChat("HANDSHAKE", "authorized", {
      merchant_id: auth.merchantId,
      outlet_id: auth.outletId,
      role: auth.role,
    });
    return auth;
  } catch (error) {
    if (error instanceof AuthError) {
      logAiChatError("HANDSHAKE", "rejected", {
        status: error.status,
        reason: error.message,
      });
      throw error;
    }
    logAiChatError("HANDSHAKE", "unexpected failure", {
      reason: error instanceof Error ? error.message : String(error),
    });
    throw new AuthError(500, "Handshake failure");
  }
}

/**
 * The real synthesis port: GLM agent with the chat-store Memory
 * (Observational Memory on the dedicated AI DB). Thread context comes
 * from memoryCtx; the client sends ONLY the new message (OM contract).
 */
function synthesisPort(
  env: Bindings,
  memory: ReturnType<typeof createChatMemory>,
  tools?: ToolsInput
): { port: SynthesisPort } {
  const agent = withChatMemory(memory, tools);
  return {
    port: {
      async *stream(question, _state, memoryCtx) {
        // GLM-driven (D3 v2): the question alone; data arrives via the
        // request_data tool's results, which Mastra persists into the
        // thread as tool-result messages (the tool-data blocks).
        const prompt = question;
        const result = await agent.stream(prompt, {
          memory: {
            thread: memoryCtx.threadId,
            resource: memoryCtx.resourceId,
          },
        });
        // Hybrid protocol (option B): map Mastra's fullStream — reasoning
        // chunks become thinking-delta when the model emits them; text
        // chunks become the visible answer. GLM flash may emit no
        // reasoning at all; the loop-phase events (option A) already
        // populated the thinking block by then.
        for await (const chunk of result.fullStream) {
          if (chunk.type === "reasoning-delta") {
            yield { kind: "thinking" as const, text: chunk.payload.text };
          } else if (chunk.type === "text-delta") {
            yield { kind: "text" as const, text: chunk.payload.text };
          } else if (chunk.type === "tool-call") {
            yield {
              kind: "tool" as const,
              tool: chunk.payload.toolName,
              status: "running" as const,
            };
          } else if (chunk.type === "tool-result") {
            yield {
              kind: "tool" as const,
              tool: chunk.payload.toolName,
              status: "done" as const,
            };
          }
        }
      },
    },
  };
}

app.get("/v1/me", async (c) => {
  let auth: AuthContext;
  try {
    auth = await authorizeMiddleware(c.req.raw, c.env);
  } catch (error) {
    const status = error instanceof AuthError ? error.status : 500;
    return c.json({ error: "unauthorized" }, status as 401 | 403 | 500);
  }
  // The client derives its ONE per-user thread id from principalId —
  // owner and manager threads never mix, and the id survives reinstalls.
  return c.json({
    principalId: auth.principalId,
    role: auth.role,
    merchantId: auth.merchantId,
  });
});

app.post("/v1/chat", async (c) => {
  let auth: AuthContext;
  try {
    auth = await authorizeMiddleware(c.req.raw, c.env);
  } catch (error) {
    const status = error instanceof AuthError ? error.status : 500;
    return c.json({ error: "unauthorized" }, status as 401 | 403 | 500);
  }
  c.set("auth", auth);

  const body = (await c.req.json()) as Partial<ChatRequestBody>;
  if (
    typeof body.threadId !== "string" ||
    typeof body.message !== "string" ||
    body.message.length === 0
  ) {
    return c.json({ error: "threadId and message are required" }, 400);
  }

  setSubqRuntimeApiKey(c.env.SUBQ_API_KEY);
  const db = createBusinessDb(
    c.env.BUSINESS_TURSO_DATABASE_URL,
    c.env.BUSINESS_TURSO_AUTH_TOKEN
  );
  // Shared *view* for the snap subagents: the raw prior conversation
  // (fetched ONCE per request, before the new message is persisted —
  // so strictly previous turns). For request_data's staleness check
  // (tool-data contract); GLM gets history via OM instead.
  const memory = createChatMemory({
    AI_TURSO_DATABASE_URL: c.env.AI_TURSO_DATABASE_URL,
    AI_TURSO_AUTH_TOKEN: c.env.AI_TURSO_AUTH_TOKEN,
  });
  const conversation = await recentTurns(memory, {
    threadId: body.threadId as string,
    resourceId: auth.merchantId,
  });
  // Per-request deps for the request_data subagent (D3 v2): the snap
  // loop runs INSIDE the tool when GLM asks for data; each request gets
  // fresh deps so the per-turn invocation cap resets. The distilled
  // request goes to snap WITHOUT the conversation block — GLM already
  // resolved references ("yang tadi" → product name).
  const requestDataDeps: RequestDataDeps = {
    db,
    ctx: {
      ftsMode: c.env.FTS_MODE === "turso" ? "turso" : "fts5",
      merchantId: auth.merchantId,
      outletId: auth.outletId ?? undefined,
      role: auth.role,
    },
    classifier: makeClassifierPort(async (state, question) => {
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
            ) as ImportedJSONValue,
          },
        ],
      });
      return {
        answers: result.answers as Record<
          RouterQuestionId,
          RouterAnswers[RouterQuestionId]
        >,
      };
    }, auth),
    history: {
      messages: [...conversation]
        .reverse()
        .map((turn) => ({ role: turn.role, text: turn.text })),
    },
    now: new Date(),
    calls: 0,
  };
  const requestDataTool = createRequestDataTool(requestDataDeps);
  const { port: synthesis } = synthesisPort(c.env, memory, {
    request_data: requestDataTool,
  });

  // Preflight guard (fail-open): snap answers atomic hazard questions;
  // on snap failure we allow with degraded=true and log at error level.
  const guard: GuardPort = {
    async check(question) {
      try {
        const result = await guardClassifier.decide({
          state: [
            {
              type: "json",
              value: JSON.parse(
                JSON.stringify({ question, conversation })
              ) as ImportedJSONValue,
            },
          ],
        });
        const prob = (id: GuardQuestionId): number => {
          const answer = result.answers[id];
          return answer.type === "boolean" ? answer.probability : 0;
        };
        const answers: GuardAnswers = {
          jailbreak: prob("jailbreak"),
          harmful_request: prob("harmful_request"),
          sensitive_data: prob("sensitive_data"),
          pos_business_question: prob("pos_business_question"),
        };
        const verdict = guardVerdict(answers);
        logGuardDecision({ answers, auth, verdict });
        return {
          allow: verdict.allow,
          reason: verdict.reason,
          refusalText: verdict.allow
            ? undefined
            : guardRefusalText(verdict.reason ?? "off-topic"),
        };
      } catch (error) {
        // Fail-open degraded: allow, flag, log — never block a merchant
        // because the classifier is down.
        logAiChatError("GUARD", "guard snap failed, fail-open", {
          merchant_id: auth.merchantId,
          reason: error instanceof Error ? error.message : String(error),
        });
        return { allow: true };
      }
    },
  };

  const startedAt = Date.now();
  return streamSSE(c, async (stream) => {
    try {
      for await (const event of runChatPipeline({
        auth,
        question: body.message as string,
        threadId: body.threadId as string,
        guard,
        synthesis,
        events: {
          onPhase: () => {},
          onTool: (tool, status, rows) => {
            logAiChat(
              "TOOL",
              status === "running" ? "tool running" : "tool done",
              {
                merchant_id: auth.merchantId,
                tool,
                rows,
              }
            );
          },
        },
      })) {
        // Progress events (thinking-delta/phase/tool) stream through;
        // terminal events (done/error) log first. Error is terminal.
        if (event.type === "done" || event.type === "error") {
          logAiChat("CHAT", "terminal", {
            merchant_id: auth.merchantId,
            type: event.type,
            duration_ms: Date.now() - startedAt,
            ...(event.type === "error" ? { reason: event.message } : {}),
          });
        }
        await stream.writeSSE({ data: JSON.stringify(event) });
        if (event.type === "error") {
          return;
        }
      }
    } catch (error) {
      logAiChatError("CHAT", "stream failure", {
        merchant_id: auth.merchantId,
        reason: error instanceof Error ? error.message : String(error),
      });
      await stream.writeSSE({
        data: JSON.stringify({
          type: "error",
          message: "Stream failure",
        } satisfies ChatEvent),
      });
    }
  });
});

// Custom-domain mount: the deployed worker is routed at
// umkm-smart.hieka.id/ai/* — serve the whole app under that prefix as
// well (workers.dev keeps the unprefixed paths for local/dev).
app.route("/ai", app);

export default app;