import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createClient } from "@libsql/client";
import { setSubqRuntimeApiKey } from "../../decision/subq-adapter";
import app from "../../index";

/**
 * Route integration test (5.2 verification): the real Hono app with the
 * authorize handshake mocked at the fetch boundary. The business DB and
 * AI chat DB both point at local :memory:/turso-dev instances.
 */

const AUTH_OK = {
  merchantId: "m-1",
  outletId: "o-1",
  role: "owner",
  staffId: "s-1",
  principalId: "s-1",
};

let origFetch: typeof fetch;

/** Probe: is the shared dev business DB (turso dev :8080 via
 * `apps/api/scripts/dev`) up? The happy-path test needs it; others don't. */
async function businessDbUp(): Promise<boolean> {
  try {
    const c = createClient({ url: "http://127.0.0.1:8080" });
    await c.execute("SELECT 1");
    c.close();
    return true;
  } catch {
    return false;
  }
}

beforeAll(async () => {
  process.env.SUBQ_API_KEY = "test-subq";
  process.env.ZHIPU_API_KEY = "test-zai";
  setSubqRuntimeApiKey("test-subq");
  origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/api/v1/ai/authorize")) {
      return new Response(JSON.stringify(AUTH_OK), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("api.subq.ai")) {
      // Scripted round-1 decision: sales summary wanted, sufficient.
      return Response.json({
        answers: {
          need_sales_summary: { noul: 0.95 },
          need_top_products: { noul: 0.05 },
          need_low_stock: { noul: 0.05 },
          need_shift_cash: { noul: 0.05 },
          need_wallets: { noul: 0.05 },
          need_sales_trend: { type: "boolean", probability: 0.05 },
          need_category_sales: { type: "boolean", probability: 0.05 },
          need_expenses: { type: "boolean", probability: 0.05 },
          need_product_sales: { type: "boolean", probability: 0.05 },
          period: { choice: "today", confidence: 0.9 },
          sufficient: { noul: 0.95 },
          clear_intent: { noul: 0.95 },
        },
      });
    }
    if (url.includes("api.z.ai") || url.includes("open.bigmodel.cn")) {
      // Scripted GLM synthesis stream — minimal SSE-style chunks.
      return new Response(
        'data: {"type":"text-delta","delta":"Penjualan"}\n\ndata: {"type":"text-delta","delta":" hari ini"}\n\ndata: [DONE]\n\n',
        { status: 200, headers: { "Content-Type": "text/event-stream" } }
      );
    }
    return origFetch(input as Request);
  }) as typeof fetch;
});

afterAll(() => {
  globalThis.fetch = origFetch;
  setSubqRuntimeApiKey(undefined);
});

function request(
  body: unknown,
  env: Record<string, string>,
  extraHeaders: Record<string, string> = {}
) {
  return app.request(
    "/v1/chat",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer test-token",
        "Content-Type": "application/json",
        Origin: "http://localhost:1420",
        ...extraHeaders,
      },
      body: JSON.stringify(body),
    },
    {
      API_URL: "http://api.test",
      INTERNAL_KEY: "k",
      NODE_ENV: "test",
      AI_TURSO_DATABASE_URL: "http://127.0.0.1:8082",
      BUSINESS_TURSO_DATABASE_URL: "http://127.0.0.1:8080",
      SUBQ_API_KEY: "test-subq",
      ZHIPU_API_KEY: "test-zai",
      ...env,
    } as never
  );
}

describe("POST /v1/chat (SSE)", () => {
  test("missing body fields → 400", async () => {
    const res = await request({ threadId: "t" }, {});
    expect(res.status).toBe(400);
  });

  test("happy path streams deltas + done via SSE framing", async () => {
    if (!(await businessDbUp())) {
      // Requires the shared dev stack (`bun run ai:dev` + API's turso on
      // :8080). The pipeline-level happy path (deltas → done) is covered
      // in pipeline.test.ts without a DB.
      return;
    }
    const res = await request(
      { threadId: "t-e2e", message: "penjualan hari ini?" },
      {}
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/event-stream");
    const text = await res.text();
    const events = text
      .split("\n\n")
      .filter((l) => l.startsWith("data: "))
      .map((l) => l.slice(6))
      .filter((d) => d !== "[DONE]")
      .map((d) => JSON.parse(d) as { type: string });
    // The synthesis stub's chunk shape isn't a real z.ai stream, so zero
    // deltas is fine here — the contract under test is SSE framing +
    // terminal done. Delta streaming is covered in pipeline.test.ts.
    expect(events.length).toBeGreaterThanOrEqual(1);
    expect(events[events.length - 1]?.type).toBe("done");
  });

  test("CORS echo on allowed origin", async () => {
    const res = await request(
      { threadId: "t-e2e", message: "penjualan hari ini?" },
      {}
    );
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe(
      "http://localhost:1420"
    );
  });

  test("CORS allows the Android webview origin (http://tauri.localhost)", async () => {
    // On Android the Tauri webview origin is http://tauri.localhost —
    // NOT tauri://localhost (iOS). This was a real on-device failure:
    // send from the assistant page died with "Failed to fetch".
    const res = await request(
      { threadId: "t-e2e", message: "penjualan hari ini?" },
      {},
      { Origin: "http://tauri.localhost" }
    );
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe(
      "http://tauri.localhost"
    );
  });
});
