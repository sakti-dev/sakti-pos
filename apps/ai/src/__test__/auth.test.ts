import { afterAll, afterEach, describe, expect, test, vi } from "vitest";

// The handshake unit under test — fetch is mocked at the global boundary.
const mockFetch = vi.fn();
const originalFetch = globalThis.fetch;
globalThis.fetch = mockFetch as unknown as typeof fetch;
afterEach(() => {
  mockFetch.mockClear();
});
afterAll(() => {
  globalThis.fetch = originalFetch;
});

const envOk: Env = {
  AI_TURSO_DATABASE_URL: "http://127.0.0.1:8082",
  BUSINESS_TURSO_DATABASE_URL: "http://127.0.0.1:8080",
  API_URL: "https://api.example.com",
  NODE_ENV: "test",
  INTERNAL_KEY: "secret-1",
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function makeRequest(auth?: string): Request {
  return new Request("https://ai.example.com/v1/chat", {
    method: "POST",
    headers: auth ? { authorization: auth } : {},
    body: "{}",
  });
}

describe("authorize handshake", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  test("success resolves tenancy and forwards token + internal key", async () => {
    mockFetch.mockResolvedValue(
      jsonResponse(200, {
        merchantId: "m-1",
        outletId: "o-1",
        role: "supervisor",
        staffId: "s-1",
        principalId: "s-1",
      })
    );

    const { authorize } = await import("../auth");
    const auth = await authorize(makeRequest("Bearer sakti_dev_x"), envOk);

    expect(auth).toEqual({
      merchantId: "m-1",
      outletId: "o-1",
      role: "supervisor",
      staffId: "s-1",
      principalId: "s-1",
    });
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.example.com/api/v1/ai/authorize");
    const sentHeaders = new Headers(init.headers as HeadersInit);
    expect(sentHeaders.get("authorization")).toBe("Bearer sakti_dev_x");
    expect(sentHeaders.get("x-internal-key")).toBe("secret-1");
  });

  test("null outletId passes through; staffId null for cloud sessions", async () => {
    mockFetch.mockResolvedValue(
      jsonResponse(200, {
        merchantId: "m-2",
        outletId: null,
        role: "owner",
        staffId: null,
        principalId: "u-1",
      })
    );

    const { authorize } = await import("../auth");
    const auth = await authorize(makeRequest("Bearer sess"), envOk);
    expect(auth.outletId).toBeNull();
    expect(auth.role).toBe("owner");
  });

  test("missing bearer token is 401 without any API call", async () => {
    const { authorize } = await import("../auth");
    await expect(authorize(makeRequest(), envOk)).rejects.toMatchObject({
      status: 401,
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  test("missing INTERNAL_KEY config fails closed with 500", async () => {
    const { authorize } = await import("../auth");
    await expect(
      authorize(makeRequest("Bearer x"), {
        ...envOk,
        INTERNAL_KEY: undefined,
      })
    ).rejects.toMatchObject({ status: 500 });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  test("API 401 propagates as 401", async () => {
    mockFetch.mockResolvedValue(jsonResponse(401, { error: "Unauthorized" }));
    const { authorize } = await import("../auth");
    await expect(
      authorize(makeRequest("Bearer bad"), envOk)
    ).rejects.toMatchObject({ status: 401 });
  });

  test("API network failure is 502, not a crash", async () => {
    mockFetch.mockRejectedValue(new Error("connect ECONNREFUSED"));
    const { authorize } = await import("../auth");
    await expect(
      authorize(makeRequest("Bearer x"), envOk)
    ).rejects.toMatchObject({ status: 502 });
  });

  test("API 500 is 502 upstream error", async () => {
    mockFetch.mockResolvedValue(new Response("boom", { status: 500 }));
    const { authorize } = await import("../auth");
    await expect(
      authorize(makeRequest("Bearer x"), envOk)
    ).rejects.toMatchObject({ status: 502 });
  });

  test("malformed authorize payload is 502", async () => {
    mockFetch.mockResolvedValue(jsonResponse(200, { role: "owner" }));
    const { authorize } = await import("../auth");
    await expect(
      authorize(makeRequest("Bearer x"), envOk)
    ).rejects.toMatchObject({ status: 502 });
  });
});

describe("role gate", () => {
  function makeAuth(role: string) {
    return {
      merchantId: "m-1",
      principalId: "u-owner",
      outletId: null,
      role,
      staffId: null,
    };
  }

  test("owner and supervisor pass", async () => {
    mockFetch
      .mockResolvedValueOnce(
        jsonResponse(200, { ...makeAuth("owner"), merchantId: "m-1" })
      )
      .mockResolvedValueOnce(
        jsonResponse(200, { ...makeAuth("supervisor"), merchantId: "m-1" })
      );
    const { authorize } = await import("../auth");
    await expect(
      authorize(makeRequest("Bearer x"), envOk)
    ).resolves.toMatchObject({ role: "owner" });
    await expect(
      authorize(makeRequest("Bearer y"), envOk)
    ).resolves.toMatchObject({ role: "supervisor" });
  });

  test("kasir is 403 before any model work", async () => {
    mockFetch.mockResolvedValue(
      jsonResponse(200, { ...makeAuth("kasir"), merchantId: "m-1" })
    );
    const { authorize } = await import("../auth");
    await expect(
      authorize(makeRequest("Bearer x"), envOk)
    ).rejects.toMatchObject({ status: 403 });
  });

  test("unknown role string is denied by default", async () => {
    mockFetch.mockResolvedValue(
      jsonResponse(200, { ...makeAuth("manager"), merchantId: "m-1" })
    );
    const { authorize } = await import("../auth");
    await expect(
      authorize(makeRequest("Bearer x"), envOk)
    ).rejects.toMatchObject({ status: 403 });
  });
});
