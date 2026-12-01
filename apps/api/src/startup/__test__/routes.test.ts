import { beforeEach, describe, expect, test, vi } from "vitest";

const mockInsert = vi.fn();
const mockSelect = vi.fn();
const mockGetSessionFromRequest = vi.fn();
const mockGetActiveDeviceByToken = vi.fn();
interface MockDb {
  insert: typeof mockInsert;
  select: typeof mockSelect;
  transaction: (fn: (tx: MockDb) => Promise<unknown>) => Promise<unknown>;
}
const mockValues = vi.fn();

const mockDb: MockDb = {
  insert: mockInsert,
  select: mockSelect,
  transaction: async (fn) => await fn(mockDb),
};

vi.mock("../../db", () => ({
  db: mockDb,
}));

vi.mock("../../lib/session", () => ({
  getBearerToken: (request: Request) => {
    const authHeader = request.headers.get("authorization");
    return authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;
  },
  getSessionFromRequest: (...args: unknown[]) =>
    mockGetSessionFromRequest(...args),
}));

vi.mock("../../devices/service", () => ({
  getActiveDeviceByToken: (...args: unknown[]) =>
    mockGetActiveDeviceByToken(...args),
  isDeviceToken: (token: unknown) =>
    typeof token === "string" && token.startsWith("sakti_dev_"),
}));

const mockEnv: Record<string, string> = {
  BUSINESS_TURSO_DATABASE_URL: "http://127.0.0.1:8080",
  BUSINESS_TURSO_AUTH_TOKEN: "",
  GOOGLE_CLIENT_ID: "",
  GOOGLE_CLIENT_SECRET: "",
  API_URL: "http://localhost:3001",
  NODE_ENV: "development",
};

vi.mock("cloudflare:workers", () => ({
  env: mockEnv,
}));

const { startupRoutes } = await import("../routes");

function makeJsonRequest(
  path: string,
  options: { body?: unknown; bearer?: string; cookie?: string } = {}
) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  if (options.bearer) {
    headers.authorization = `Bearer ${options.bearer}`;
  }
  if (options.cookie) {
    headers.cookie = options.cookie;
  }

  return startupRoutes.compile().handle(
    new Request(`http://localhost${path}`, {
      body: options.body ? JSON.stringify(options.body) : undefined,
      headers,
      method: "POST",
    })
  );
}

/**
 * Select queue — one entry per query: 1) outlet, 2) merchant access,
 * 3) existing wallets, 4) payment settings. Each `where()` is awaitable
 * (some selects chain `.limit`, some don't).
 */
function selectQueue(rows: unknown[][]) {
  let callIndex = 0;
  mockSelect.mockImplementation(() => ({
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockImplementation(() => {
        const result = Promise.resolve(rows[callIndex] ?? []);
        callIndex += 1;
        return Object.assign(result, {
          limit: () => result,
        });
      }),
    }),
  }));
}

const outletRow = { id: "outlet-1", merchantId: "merchant-1" };
const session = { id: "session-1", userId: "user-1" };

beforeEach(() => {
  delete mockEnv.MIN_APP_VERSION;
  delete mockEnv.MIN_APP_VERSION_DEADLINE;
  vi.clearAllMocks();
  mockInsert.mockReset();
  mockSelect.mockReset();
  mockGetSessionFromRequest.mockReset();
});

describe("startup handshake", () => {
  test("returns 401 when no session", async () => {
    mockGetSessionFromRequest.mockResolvedValue(null);

    const response = await makeJsonRequest("/api/v1/startup", {
      body: { outletId: "outlet-1" },
    });

    expect(response.status).toBe(401);
  });

  test("returns 404 for an unknown outlet", async () => {
    mockGetSessionFromRequest.mockResolvedValue(session);
    selectQueue([[]]);

    const response = await makeJsonRequest("/api/v1/startup", {
      body: { outletId: "nope" },
    });

    expect(response.status).toBe(404);
  });

  test("seeds the Tunai wallet only when QRIS is off", async () => {
    mockGetSessionFromRequest.mockResolvedValue(session);
    selectQueue([
      [outletRow], // outlet
      [{ id: "um-1" }], // merchant access
      [], // existing wallets: none
      [
        {
          qrisDinamisEnabled: false,
          qrisStatisEnabled: false,
        },
      ], // payment settings
    ]);
    mockInsert.mockReturnValue({ values: mockValues });

    const response = await makeJsonRequest("/api/v1/startup", {
      body: { outletId: "outlet-1" },
    });
    const json = (await response.json()) as {
      applied: string[];
      ok: boolean;
    };

    expect(json.ok).toBe(true);
    expect(json.applied).toEqual(["ensure_default_wallets"]);
    expect(mockInsert).toHaveBeenCalledTimes(1);
  });

  test("response omits minAppVersion when the env gate is unset", async () => {
    mockGetSessionFromRequest.mockResolvedValue(session);
    selectQueue([
      [outletRow], // outlet
      [{ id: "um-1" }], // merchant access
      [], // existing wallets
      [{ qrisDinamisEnabled: false, qrisStatisEnabled: false }],
    ]);
    mockInsert.mockReturnValue({ values: mockValues });

    const response = await makeJsonRequest("/api/v1/startup", {
      body: { outletId: "outlet-1" },
    });
    const json = (await response.json()) as { minAppVersion?: string };

    expect(json.minAppVersion).toBeUndefined();
  });

  test("response carries minAppVersion when the env gate is set", async () => {
    mockEnv.MIN_APP_VERSION = "1.5.0";
    mockGetSessionFromRequest.mockResolvedValue(session);
    selectQueue([
      [outletRow], // outlet
      [{ id: "um-1" }], // merchant access
      [], // existing wallets
      [{ qrisDinamisEnabled: false, qrisStatisEnabled: false }],
    ]);
    mockInsert.mockReturnValue({ values: mockValues });

    const response = await makeJsonRequest("/api/v1/startup", {
      body: { outletId: "outlet-1" },
    });
    const json = (await response.json()) as { minAppVersion?: string };

    expect(json.minAppVersion).toBe("1.5.0");
  });

  test("seeds both wallets when QRIS is enabled", async () => {
    mockGetSessionFromRequest.mockResolvedValue(session);
    selectQueue([
      [outletRow],
      [{ id: "um-1" }],
      [],
      [{ qrisDinamisEnabled: true, qrisStatisEnabled: false }],
    ]);
    mockInsert.mockReturnValue({ values: mockValues });

    const response = await makeJsonRequest("/api/v1/startup", {
      body: { outletId: "outlet-1" },
    });
    const json = (await response.json()) as { applied: string[] };

    expect(json.applied).toEqual([
      "ensure_default_wallets",
      "ensure_qris_wallet",
    ]);
    expect(mockInsert).toHaveBeenCalledTimes(2);
  });

  test("is a no-op when both wallets already exist", async () => {
    mockGetSessionFromRequest.mockResolvedValue(session);
    selectQueue([
      [outletRow],
      [{ id: "um-1" }],
      [
        { id: "w-1", type: "cash" },
        { id: "w-2", type: "qris" },
      ],
      [{ qrisDinamisEnabled: true, qrisStatisEnabled: true }],
    ]);
    mockInsert.mockReturnValue({ values: mockValues });

    const response = await makeJsonRequest("/api/v1/startup", {
      body: { outletId: "outlet-1" },
    });
    const json = (await response.json()) as { applied: string[] };

    expect(json.applied).toEqual([]);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  test("backfills a missing QRIS wallet when only cash exists", async () => {
    mockGetSessionFromRequest.mockResolvedValue(session);
    selectQueue([
      [outletRow],
      [{ id: "um-1" }],
      [{ id: "w-1", type: "cash" }],
      [{ qrisDinamisEnabled: false, qrisStatisEnabled: true }],
    ]);
    mockInsert.mockReturnValue({ values: mockValues });

    const response = await makeJsonRequest("/api/v1/startup", {
      body: { outletId: "outlet-1" },
    });
    const json = (await response.json()) as { applied: string[] };

    expect(json.applied).toEqual(["ensure_qris_wallet"]);
    expect(mockInsert).toHaveBeenCalledTimes(1);
  });

  test("forbids a user without merchant access", async () => {
    mockGetSessionFromRequest.mockResolvedValue(session);
    selectQueue([
      [outletRow],
      [], // no userMerchants row
    ]);

    const response = await makeJsonRequest("/api/v1/startup", {
      body: { outletId: "outlet-1" },
    });

    expect(response.status).toBe(403);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  test("POST /api/v1/startup with a device token applies the store invariants", async () => {
    mockGetActiveDeviceByToken.mockResolvedValue({
      id: "device-1",
      merchantId: "merchant-1",
      outletId: "outlet-1",
      staffId: null,
    });
    // queue: 1) outlet, 2) existing wallets (none), 3) payment settings
    mockSelect.mockImplementation(() => ({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockImplementation(() => {
          const rows = queue.shift() ?? [];
          const result = Promise.resolve(rows);
          return Object.assign(result, { limit: () => result });
        }),
      }),
    }));
    const queue = [[{ id: "outlet-1", merchantId: "merchant-1" }], [], []];
    mockInsert.mockImplementation(() => ({
      values: vi.fn().mockResolvedValue(undefined),
    }));

    const response = await makeJsonRequest("/api/v1/startup", {
      bearer: "sakti_dev_abc",
      body: { outletId: "outlet-1" },
    });

    expect(response.status).toBe(200);
    const decoded = (await response.json()) as Record<string, unknown>;
    expect(decoded.applied).toContain("ensure_default_wallets");
    expect(mockInsert).toHaveBeenCalled();
  });
});
