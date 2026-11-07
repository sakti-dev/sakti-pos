import type {
  Experimental_DecisionModelV4 as DecisionModelV4,
  Experimental_DecisionModelV4Answer as DecisionModelV4Answer,
  Experimental_DecisionModelV4CallOptions as DecisionModelV4CallOptions,
  Experimental_DecisionModelV4Question as DecisionModelV4Question,
  Experimental_DecisionModelV4Result as DecisionModelV4Result,
  Experimental_DecisionModelV4State as DecisionModelV4State,
  SharedV4Warning,
} from "@ai-sdk/provider";

/**
 * Runtime API-key override for environments without `process.env`
 * (Cloudflare Workers). The route sets this once at startup from its
 * `env` bindings; tests can set it too.
 */
let runtimeApiKey: string | undefined;

export function setSubqRuntimeApiKey(key: string | undefined): void {
  runtimeApiKey = key;
}

/**
 * SubQ Snap adapter (design D4): implements the AI SDK DecisionModelV4
 * contract on top of SubQ's Decisions API (POST /v1/systemone), which is
 * NOT OpenAI-compatible. Snap's answer shape maps to the AI SDK's:
 * `noul` (probability the statement is true) → `boolean` answer;
 * `choice` → choice answer with `confidence` as the probability
 * distribution reduced to the winner; `score` → score answer likewise.
 * Snap has no `box` support — excluded from supportedQuestionTypes.
 */

const SUBQ_BASE_URL = "https://api.subq.ai/v1";
export const SUBQ_SNAP_MODEL_ID = "subq-snap-1.1";

export class SubqDecisionError extends Error {
  readonly status: number;
  readonly errorType: string;

  constructor(status: number, errorType: string, message: string) {
    super(`SubQ ${status} ${errorType}: ${message}`);
    this.name = "SubqDecisionError";
    this.status = status;
    this.errorType = errorType;
  }
}

interface SubqAnswer {
  choice?: string;
  confidence?: number;
  legend?: Record<string, string>;
  /** noul probability / choice / score confidence, in [0, 1]. */
  noul?: number;
  score?: number;
}

interface SubqResponse {
  answers: Record<string, SubqAnswer>;
}

/** Convert a state into the JSON-compatible value SubQ expects. */
function stateToJson(state: DecisionModelV4State): unknown {
  const parts = state.map((part) => {
    if (part.type === "json") {
      return part.value;
    }
    if (part.type === "text") {
      return part.text;
    }
    // File parts (images): SubQ Snap accepts images, but the router
    // never sends them — surface an explicit marker instead of
    // silently dropping data the decision might depend on.
    return `[unsupported state part: ${part.type}]`;
  });
  return parts.length === 1 ? parts[0] : parts;
}

/**
 * Convert a Mastra question into SubQ's question shape. Type mapping:
 * boolean → noul, choice/score pass through with their criteria.
 */
function questionToSubq(question: DecisionModelV4Question): unknown {
  switch (question.type) {
    case "boolean": {
      // SubQ's schema REQUIRES criteria on noul questions (true/false
      // descriptions); synthesize generic ones when omitted.
      const criteria = question.criteria ?? {
        true: "The statement is true",
        false: "The statement is false",
      };
      return {
        type: "noul",
        instructions: question.instructions ?? null,
        criteria,
      };
    }
    case "choice":
      return {
        type: "choice",
        instructions: question.instructions ?? null,
        criteria: question.criteria,
      };
    case "score":
      return {
        type: "score",
        instructions: question.instructions ?? null,
        criteria: question.criteria,
      };
    default:
      // 'box' is filtered by supportedQuestionTypes before I/O, but
      // fail loudly if one ever slips through.
      throw new Error("SubQ Snap does not support question type");
  }
}

function toAiSdkAnswer(
  questionType: DecisionModelV4Question["type"],
  answer: SubqAnswer
): DecisionModelV4Answer {
  switch (questionType) {
    case "boolean": {
      const probability = answer.noul;
      if (typeof probability !== "number") {
        throw new Error("SubQ noul answer missing probability");
      }
      return { type: "boolean", probability };
    }
    case "choice": {
      if (typeof answer.choice !== "string") {
        throw new Error("SubQ choice answer missing choice");
      }
      // SubQ reports only the winner's `confidence`, not a full
      // distribution. Mastra validates that supplied probabilities
      // cover EVERY option, so omit them — the confidence value is
      // folded into the classifier span/logs by the caller instead.
      return { type: "choice", choice: answer.choice };
    }
    case "score": {
      if (typeof answer.score !== "number") {
        throw new Error("SubQ score answer missing score");
      }
      // Same partial-distribution rule as choice: omit probabilities.
      return { type: "score", score: answer.score };
    }
    default:
      return { type: "refusal" };
  }
}

export interface CreateSubqSnapOptions {
  apiKey?: string;
  /** Test seam: override the fetch boundary. */
  fetchImpl?: typeof fetch;
  modelId?: string;
}

export function createSubqSnap(
  options: CreateSubqSnapOptions = {}
): DecisionModelV4 {
  const modelId = options.modelId ?? SUBQ_SNAP_MODEL_ID;
  // Resolved at call time so test mocks that replace globalThis.fetch
  // after module import are honored (and workerd injects its fetch).
  const fetchImpl =
    options.fetchImpl ??
    ((...args: Parameters<typeof fetch>) => fetch(...args));

  return {
    specificationVersion: "v4",
    provider: "subq.decision",
    modelId,
    supportedQuestionTypes: ["choice", "score", "boolean"],

    async doDecide({
      state,
      questions,
      abortSignal,
    }: DecisionModelV4CallOptions): Promise<DecisionModelV4Result> {
      const apiKey =
        options.apiKey ?? runtimeApiKey ?? process.env.SUBQ_API_KEY;
      if (!apiKey) {
        throw new SubqDecisionError(500, "config", "SUBQ_API_KEY is not set");
      }

      const body = {
        model: modelId,
        state: stateToJson(state),
        questions: Object.fromEntries(
          Object.entries(questions).map(([id, question]) => [
            id,
            questionToSubq(question),
          ])
        ),
      };

      const response = await fetchImpl(`${SUBQ_BASE_URL}/systemone`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal: abortSignal,
      });

      if (!response.ok) {
        let errorType = "unknown";
        let message = response.statusText;
        try {
          const detail = (await response.json()) as {
            detail?: { error_type?: string; message?: string };
          };
          errorType = detail.detail?.error_type ?? errorType;
          message = detail.detail?.message ?? message;
        } catch {
          // non-JSON error body — keep status text
        }
        throw new SubqDecisionError(response.status, errorType, message);
      }

      const payload = (await response.json()) as SubqResponse;
      const warnings: SharedV4Warning[] = [];
      const answers: Record<string, DecisionModelV4Answer> = {};

      for (const [id, question] of Object.entries(questions)) {
        const answer = payload.answers[id];
        if (!answer) {
          // SubQ returned no answer for this question — treat as a
          // refusal so the classifier's contract (one answer per
          // question) holds.
          answers[id] = { type: "refusal" };
          warnings.push({
            type: "other",
            message: `SubQ returned no answer for question "${id}"`,
          });
          continue;
        }
        answers[id] = toAiSdkAnswer(question.type, answer);
      }

      return { answers, warnings };
    },
  };
}
