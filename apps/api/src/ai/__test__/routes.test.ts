import { afterEach, describe, expect, test, vi } from "vitest";

/**
 * Result rows for the NEXT select call. One entry per query the route
 * runs, consumed in order.
 */
const selectQueue: unknown[][] = [];

const mockSelect = vi.fn();

/**
 * Drizzle chain mock (thenable pattern): `.where()` returns an object that
 * is BOTH awaitable (direct-await queries) AND chainable (`.limit(1)`
 * queries) — no endWithLimit flags, no runner-specific semantics.
 */
mockSelect.mockImplementation(() => {
  const rows = selectQueue.shift() ?? [];
  return {
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockImplementation(() =>
        Object.assign(Promise.resolve(rows), {
          limit: vi.fn().mockResolvedValue(rows),
        })
      ),
    }),
  };
});

const mockDb = {
  delete: vi.fn(),
  insert: vi.fn(),
  select: mockSelect,
  transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
    await fn(mockDb),
  update: vi.fn(),
};

vi.mock("../../db", () => ({
  db: mockDb,
}));

vi.mock("cloudflare:workers", () => ({
  env: {
    INTERNAL_KEY: "test-internal-key",
  },
}));

const mockValidateSession = vi.fn();
vi.mock("../../lib/session", () => ({
  getBearerToken: (request: Request): string | null => {
    const authHeader = request.headers.get("authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return null;
    }
    return authHeader.slice(7);
  },
  getSessionFromRequest: (...args: unknown[]) => mockValidateSession(...args),
}));

const mockGetActiveDeviceByToken = vi.fn();
vi.mock("../../devices/service", () => ({
  getActiveDeviceByToken: (...args: unknown[]) =>
    mockGetActiveDeviceByToken(...args),
  isDeviceToken: (token: string | null | undefined): boolean =>
    typeof token === "string" && token.startsWith("sakti_dev_"),
}));

process.env.INTERNAL_KEY = "test-internal-key";

const { aiRoutes } = await import("../routes");

/**
 * The route issues up to two select chains: the device→staff lookup
 * (`.limit(1)`) and the user_merchants membership list (awaited directly,
 * no limit). Each queueSelect call passes the RESULT ROWS for one query
 * (the thenable mock serves both await and .limit shapes).
 */

function queueSelect(rows: unknown[]): void {
  selectQueue.push(rows);
}

function makeRequest(
  options: { bearer?: string; internalKey?: string; body?: unknown } = {}
) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  if (options.bearer !== undefined) {
    headers.authorization = `Bearer ${options.bearer}`;
  }
  if (options.internalKey !== undefined) {
    headers["x-internal-key"] = options.internalKey;
  }
  return new Request("http://localhost/api/v1/ai/authorize", {
    body: JSON.stringify(options.body ?? {}),
    headers,
    method: "POST",
  });
}

function deviceRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "d-1",
    merchantId: "m-1",
    outletId: "o-1",
    registerId: null,
    staffId: "s-1",
    tokenHash: "h",
    createdAt: "",
    lastSeenAt: null,
    revokedAt: null,
    ...overrides,
  };
}

async function call(options?: Parameters<typeof makeRequest>[0]) {
  const response = await aiRoutes.handle(makeRequest(options));
  return {
    status: response.status,
    body: (await response.json()) as Record<string, unknown>,
  };
}

describe("POST /api/v1/ai/authorize", () => {
  afterEach(() => {
    vi.clearAllMocks();
    selectQueue.length = 0;
  });

  test("401 without the internal key header", async () => {
    const { status } = await call({
      bearer: "sakti_dev_abc",
      internalKey: undefined,
    });
    expect(status).toBe(401);
    expect(mockGetActiveDeviceByToken).not.toHaveBeenCalled();
  });

  test("401 with a wrong internal key", async () => {
    const { status } = await call({
      bearer: "sakti_dev_abc",
      internalKey: "nope",
    });
    expect(status).toBe(401);
  });

  test("401 without any bearer token", async () => {
    const { status } = await call({ internalKey: "test-internal-key" });
    expect(status).toBe(401);
  });

  test("device token resolves staff role, staff outlet first", async () => {
    mockGetActiveDeviceByToken.mockResolvedValue(deviceRow());
    queueSelect([{ role: "owner", outletId: "o-staff" }]);

    const { status, body } = await call({
      bearer: "sakti_dev_abc",
      internalKey: "test-internal-key",
    });

    expect(status).toBe(200);
    expect(body).toEqual({
      merchantId: "m-1",
      outletId: "o-staff",
      role: "owner",
      staffId: "s-1",
      principalId: "s-1",
    });
  });

  test("device token falls back to the device outlet binding", async () => {
    mockGetActiveDeviceByToken.mockResolvedValue(deviceRow());
    queueSelect([{ role: "supervisor", outletId: null }]);

    const { status, body } = await call({
      bearer: "sakti_dev_abc",
      internalKey: "test-internal-key",
    });

    expect(status).toBe(200);
    expect(body.outletId).toBe("o-1");
    expect(body.role).toBe("supervisor");
  });

  test("register-only device (no staff binding) resolves the merchant's single owner", async () => {
    // Owner's own register tablet: pairing never binds staff, so the
    // authorize resolves the role from the merchant's ONE owner membership
    // (same 1-owner-per-merchant model as the cloud-session path).
    mockGetActiveDeviceByToken.mockResolvedValue(deviceRow({ staffId: null }));
    queueSelect([{ merchantId: "m-1", role: "owner", userId: "u-owner-1" }]);
    const res = await call({
      bearer: "sakti_dev_abc",
      internalKey: "test-internal-key",
    });
    expect(res.status).toBe(200);
    const body = res.body as {
      merchantId: string;
      role: string;
      outletId: string | null;
      staffId: string | null;
      principalId: string;
    };
    expect(body.merchantId).toBe("m-1");
    expect(body.role).toBe("owner");
    expect(body.outletId).toBe("o-1");
    expect(body.staffId).toBeNull();
    // Register device: principal is the resolved owner's user id.
    expect(body.principalId).toBe("u-owner-1");
  });

  test("register device with no owner membership is 401", async () => {
    mockGetActiveDeviceByToken.mockResolvedValue(deviceRow({ staffId: null }));
    queueSelect([]);
    const out = await call({
      bearer: "sakti_dev_abc",
      internalKey: "test-internal-key",
    });
    expect(out.status).toBe(401);
  });

  test("register device with ambiguous memberships is 401, not guessed", async () => {
    mockGetActiveDeviceByToken.mockResolvedValue(deviceRow({ staffId: null }));
    queueSelect([
      { merchantId: "m-1", role: "owner" },
      { merchantId: "m-1", role: "owner" },
    ]);
    const { status } = await call({
      bearer: "sakti_dev_abc",
      internalKey: "test-internal-key",
    });
    expect(status).toBe(401);
  });

  test("revoked device is 401", async () => {
    mockGetActiveDeviceByToken.mockResolvedValue(null);
    const second = await call({
      bearer: "sakti_dev_abc",
      internalKey: "test-internal-key",
    });
    expect(second.status).toBe(401);
  });

  test("inactive staff row is 401", async () => {
    mockGetActiveDeviceByToken.mockResolvedValue(deviceRow());
    queueSelect([]);

    const { status } = await call({
      bearer: "sakti_dev_abc",
      internalKey: "test-internal-key",
    });
    expect(status).toBe(401);
  });

  test("cloud session resolves role from a single membership", async () => {
    mockValidateSession.mockResolvedValue({ userId: "u-1" });
    queueSelect([{ merchantId: "m-9", role: "owner" }]);

    const { status, body } = await call({
      bearer: "narvik-session-token",
      internalKey: "test-internal-key",
    });

    expect(mockValidateSession).toHaveBeenCalledTimes(1);
    expect(status).toBe(200);
    expect(body).toEqual({
      merchantId: "m-9",
      outletId: null,
      role: "owner",
      staffId: null,
      principalId: "u-1",
    });
  });

  test("cloud session with zero memberships is 401", async () => {
    mockValidateSession.mockResolvedValue({ userId: "u-1" });
    queueSelect([]);

    const { status } = await call({
      bearer: "narvik-session-token",
      internalKey: "test-internal-key",
    });
    expect(status).toBe(401);
  });

  test("cloud session with ambiguous memberships is 401, not guessed", async () => {
    mockValidateSession.mockResolvedValue({ userId: "u-1" });
    queueSelect([
      { merchantId: "m-9", role: "owner" },
      { merchantId: "m-10", role: "manager" },
    ]);

    const { status } = await call({
      bearer: "narvik-session-token",
      internalKey: "test-internal-key",
    });
    expect(status).toBe(401);
  });

  test("kasir role passes through for the AI worker to deny", async () => {
    mockGetActiveDeviceByToken.mockResolvedValue(deviceRow());
    queueSelect([{ role: "kasir", outletId: "o-staff" }]);

    const { status, body } = await call({
      bearer: "sakti_dev_abc",
      internalKey: "test-internal-key",
    });

    // The authorize endpoint reports the role faithfully; role gating
    // (403 for kasir) lives in the AI worker, which owns the policy.
    expect(status).toBe(200);
    expect(body.role).toBe("kasir");
  });

  test("invalid session token is 401", async () => {
    mockValidateSession.mockResolvedValue(null);

    const { status } = await call({
      bearer: "expired-session",
      internalKey: "test-internal-key",
    });
    expect(status).toBe(401);
  });
});
