import type { AuthContext } from "../auth";
import type { RouterQuestionId } from "../decision/router";
import type { RouterAnswers } from "../decision/router-log";
import { boolProbability, logRouterRound } from "../decision/router-log";
import type { ClassifierPort, LoopOutcome, LoopState } from "../tools/loop";

export type ChatEvent =
  | { type: "delta"; text: string }
  | { type: "thinking-delta"; text: string }
  | { type: "phase"; phase: "guarding" | "routing" | "answering" }
  | {
      type: "tool";
      tool: string;
      status: "running" | "done";
      rows?: number;
      ms?: number;
    }
  | { type: "done" }
  | { type: "error"; message: string };

export interface DecideResult {
  answers: Record<RouterQuestionId, RouterAnswers[RouterQuestionId]>;
}

/**
 * Adapter turning the app's decide function into the ClassifierPort the
 * loop consumes, with per-round router logging attached.
 */
export function makeClassifierPort(
  decideFn: (state: LoopState, question: string) => Promise<DecideResult>,
  auth: AuthContext
): ClassifierPort {
  return {
    async decide(state: LoopState, question: string) {
      const { answers } = await decideFn(state, question);
      logRouterRound({ auth, round: state.rounds, answers });
      // Round-1 fallback confidence = the snap's own atomic judgment
      // (`clear_intent`), not a derived statistic. Earlier versions used
      // min then max over the tool flags — but those answers mean "is
      // this data needed?", not "am I confident", so any statistic over
      // them misclassifies (min dragged every decisive answer below the
      // floor; max fired on busy states regardless of intent clarity).
      const minConfidence = boolProbability(answers.clear_intent);
      return { answers, minConfidence };
    },
  };
}

export interface SynthesisPort {
  /**
   * Streams synthesis output parts: `kind:"thinking"` = GLM reasoning
   * tokens (when the model emits them — optional, hybrid protocol B);
   * `kind:"text"` = the visible answer (always present).
   */
  stream(
    question: string,
    state: LoopState,
    memoryCtx: { threadId: string; resourceId: string }
  ): AsyncIterable<
    | { kind: "thinking"; text: string }
    | { kind: "text"; text: string }
    | {
        kind: "tool";
        tool: string;
        status: "running" | "done";
        rows?: number;
      }
  >;
}

/** Loop outcome → short failure classification for logs + client. */
export function outcomeStatus(outcome: LoopOutcome): string {
  switch (outcome.kind) {
    case "sufficient":
      return "sufficient";
    case "cap-exceeded":
      return "cap_exceeded";
    case "oscillation":
      return "oscillation";
    case "fallback-low-confidence":
      return "fallback_low_confidence";
  }
}

export interface LoopEvents {
  onPhase(phase: "guarding" | "routing" | "answering"): void;
  onTool(tool: string, status: "running" | "done", rows?: number): void;
}

/**
 * The preflight guard port: classifies the raw prompt BEFORE routing.
 * On refusal the pipeline streams the canned text and stops — the user
 * text never reaches GLM (zero generation surface for injection).
 */
export interface GuardPort {
  check(question: string): Promise<{
    allow: boolean;
    reason?: "jailbreak" | "harmful_request" | "sensitive_data" | "off-topic";
    refusalText?: string;
  }>;
}

/**
 * The chat pipeline (tasks 5.2/5.3, hybrid thinking protocol): the guard
 * screens the prompt first (phase "guarding"), then the loop emits
 * phase + tool events (option A), then synthesis streams deltas — GLM
 * reasoning when the model emits it (option B) — and any upstream
 * failure surfaces as a terminal error event, never silent truncation.
 */
export async function* runChatPipeline(input: {
  auth: AuthContext;
  question: string;
  threadId: string;
  guard?: GuardPort;
  synthesis: SynthesisPort;
  events?: LoopEvents;
}): AsyncGenerator<ChatEvent> {
  // Preflight guard: on refusal, stream the canned text and stop. The
  // guard itself is fail-open (degraded), but a guard that THROWS is a
  // pipeline bug — surface it as an error event, still fail-open.
  if (input.guard) {
    input.events?.onPhase("guarding");
    yield { type: "phase", phase: "guarding" };
    let verdict: Awaited<ReturnType<GuardPort["check"]>>;
    try {
      verdict = await input.guard.check(input.question);
    } catch (error) {
      yield {
        type: "error",
        message: error instanceof Error ? error.message : "Guard failure",
      };
      return;
    }
    if (!verdict.allow) {
      yield { type: "delta", text: verdict.refusalText ?? "" };
      yield { type: "done" };
      return;
    }
  }
  input.events?.onPhase("answering");
  yield { type: "phase", phase: "answering" };
  try {
    for await (const part of input.synthesis.stream(
      input.question,
      { rounds: 0, toolsRun: [] },
      { threadId: input.threadId, resourceId: input.auth.merchantId }
    )) {
      if (part.kind === "thinking") {
        yield { type: "thinking-delta", text: part.text };
      } else if (part.kind === "tool") {
        input.events?.onTool(part.tool, part.status, part.rows);
        yield {
          type: "tool",
          tool: part.tool,
          status: part.status,
          rows: part.rows,
        };
      } else {
        yield { type: "delta", text: part.text };
      }
    }
    yield { type: "done" };
  } catch (error) {
    yield {
      type: "error",
      message: error instanceof Error ? error.message : "Synthesis failure",
    };
  }
}
