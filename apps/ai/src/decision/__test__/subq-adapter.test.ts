import { afterEach, describe, expect, test, vi } from "bun:test";
import {
  createSubqSnap,
  SUBQ_SNAP_MODEL_ID,
  SubqDecisionError,
  setSubqRuntimeApiKey,
} from "../subq-adapter";

const mockFetch = vi.fn();
setSubqRuntimeApiKey(undefined);
const fetchImpl = mockFetch as unknown as typeof fetch;

function okResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

const QUESTIONS = {
  unsafe: {
    type: "boolean" as const,
    instructions: "Is this unsafe?",
  },
  route: {
    type: "choice" as const,
    instructions: "Which route?",
    criteria: { sales: "sales stuff", stock: "stock stuff" },
  },
  urgency: {
    type: "score" as const,
    instructions: "How urgent?",
    criteria: ["low", "high"],
  },
};

function callWith(fetchImpl: typeof fetch) {
  process.env.SUBQ_API_KEY = "test-key";
  const adapter = createSubqSnap({ apiKey: "test-key", fetchImpl });
  return adapter.doDecide({
    state: [{ type: "json", value: { message: "hello" } }],
    questions: QUESTIONS,
  });
}

describe("subq snap adapter", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  test("maps noul→boolean, choice, score answers", async () => {
    mockFetch.mockResolvedValue(
      okResponse({
        answers: {
          unsafe: { noul: 0.87 },
          route: { choice: "sales", confidence: 0.92 },
          urgency: { score: 1, confidence: 0.5 },
        },
      })
    );

    const result = await callWith(fetchImpl);

    expect(result.answers.unsafe).toEqual({
      type: "boolean",
      probability: 0.87,
    });
    expect(result.answers.route).toEqual({
      type: "choice",
      choice: "sales",
    });
    expect(result.answers.urgency).toMatchObject({
      type: "score",
      score: 1,
    });
    expect(result.warnings).toEqual([]);
  });

  test("sends model, state, and questions in SubQ's request shape", async () => {
    mockFetch.mockResolvedValue(
      okResponse({
        answers: {
          unsafe: { noul: 0.1 },
          route: { choice: "stock", confidence: 0.8 },
          urgency: { score: 0, confidence: 0.9 },
        },
      })
    );

    await callWith(fetchImpl);

    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.subq.ai/v1/systemone");
    const body = JSON.parse(String(init.body)) as {
      model: string;
      state: unknown;
      questions: Record<string, { type: string }>;
    };
    expect(body.model).toBe(SUBQ_SNAP_MODEL_ID);
    expect(body.state).toEqual({ message: "hello" });
    expect(body.questions.unsafe.type).toBe("noul");
    expect(body.questions.route.type).toBe("choice");
    expect(body.questions.urgency.type).toBe("score");
    expect(new Headers(init.headers as HeadersInit).get("authorization")).toBe(
      "Bearer test-key"
    );
  });

  test("missing answer for a question becomes a refusal + warning", async () => {
    mockFetch.mockResolvedValue(
      okResponse({
        answers: {
          unsafe: { noul: 0.5 },
          route: { choice: "sales", confidence: 0.7 },
          // urgency missing
        },
      })
    );

    const result = await callWith(fetchImpl);
    expect(result.answers.urgency).toEqual({ type: "refusal" });
    expect(result.warnings).toHaveLength(1);
  });

  test("SubQ detail error shape maps to SubqDecisionError", async () => {
    mockFetch.mockResolvedValue(
      new Response(
        JSON.stringify({
          detail: { error_type: "auth", message: "bad key" },
        }),
        { status: 401 }
      )
    );

    try {
      await callWith(fetchImpl);
      throw new Error("should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(SubqDecisionError);
      const decisionError = error as SubqDecisionError;
      expect(decisionError.status).toBe(401);
      expect(decisionError.errorType).toBe("auth");
      expect(decisionError.message).toContain("bad key");
    }
  });

  test("non-JSON error body keeps status text", async () => {
    mockFetch.mockResolvedValue(
      new Response("gateway timeout", {
        status: 504,
        statusText: "GATEWAY_TIMEOUT",
      })
    );

    try {
      await callWith(fetchImpl);
      throw new Error("should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(SubqDecisionError);
      expect((error as SubqDecisionError).status).toBe(504);
    }
  });

  test("missing API key fails fast without network", async () => {
    const adapter = createSubqSnap({ apiKey: undefined, fetchImpl });
    delete process.env.SUBQ_API_KEY;
    await expect(
      adapter.doDecide({
        state: [{ type: "json", value: "x" }],
        questions: QUESTIONS,
      })
    ).rejects.toMatchObject({ status: 500 });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  test("network failure propagates", async () => {
    mockFetch.mockRejectedValue(new Error("ECONNREFUSED"));
    await expect(callWith(fetchImpl)).rejects.toThrow("ECONNREFUSED");
  });
});
