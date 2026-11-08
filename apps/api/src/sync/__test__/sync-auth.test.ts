import { afterEach, describe, expect, test, vi } from "vitest";

const mockSelect = vi.fn();
const mockUpdate = vi.fn();
type MockFn = ReturnType<typeof vi.fn>;
interface MockDb {
  delete: MockFn;
  insert: MockFn;
  select: typeof mockSelect;
  transaction: (fn: (tx: MockDb) => Promise<unknown>) => Promise<unknown>;
  update: typeof mockUpdate;
}

const mockDb: MockDb = {
  delete: vi.fn(),
  insert: vi.fn(),
  select: mockSelect,
  transaction: async (fn) => await fn(mockDb),
  update: mockUpdate,
};

vi.mock("../../db", () => ({
  db: mockDb,
}));

const mockGetSession = vi.fn();
vi.mock("../../lib/session", () => ({
  getBearerToken: (request: Request) => {
    const authHeader = request.headers.get("authorization");
    return authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;
  },
  getSessionFromRequest: (request: Request) => mockGetSession(request),
}));

vi.mock("../../devices/service", () => ({
  getActiveDeviceByToken: (...args: unknown[]) =>
    mockGetActiveDeviceByToken(...args),
  isDeviceToken: (token: unknown) =>
    typeof token === "string" && token.startsWith("sakti_dev_"),
  resolveDeviceScope: (device: { merchantId: string }) => ({
    scopeId: device.merchantId,
    scopeType: "merchant",
  }),
  touchDevice: (...args: unknown[]) => mockTouchDevice(...args),
}));

const mockTouchDevice = vi.fn().mockResolvedValue(undefined);
const mockGetActiveDeviceByToken = vi.fn();

const { authenticateSyncRequest, resolveSyncScope } = await import(
  "../sync-auth"
);

function makeRequest(options: { bearer?: string; cookie?: string } = {}) {
  const headers: Record<string, string> = {};
  if (options.bearer) {
    headers.authorization = `Bearer ${options.bearer}`;
  }
  if (options.cookie) {
    headers.cookie = options.cookie;
  }
  return new Request("http://localhost/api/v1/sync/v1/status", { headers });
}

const tabletDevice = {
  id: "d-1",
  merchantId: "merchant-1",
  outletId: "outlet-1",
  registerId: "register-1",
  staffId: null,
  tokenHash: "h",
  createdAt: "",
  lastSeenAt: null,
  revokedAt: null,
};

const phoneDevice = {
  ...tabletDevice,
  id: "d-2",
  outletId: null,
  registerId: null,
  staffId: "staff-1",
};

describe("authenticateSyncRequest", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  test("device token authenticates without a cloud session", async () => {
    mockGetActiveDeviceByToken.mockResolvedValue(tabletDevice);

    const result = await authenticateSyncRequest(
      makeRequest({ bearer: "sakti_dev_abc" })
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.auth).toEqual({ kind: "device", device: tabletDevice });
    }
  });

  test("unknown or revoked device token is rejected with 401", async () => {
    mockGetActiveDeviceByToken.mockResolvedValue(null);

    const result = await authenticateSyncRequest(
      makeRequest({ bearer: "sakti_dev_abc" })
    );

    expect(result).toEqual({
      ok: false,
      status: 401,
      body: { error: "Unauthorized" },
    });
  });

  test("cloud session still authenticates (grandfathered devices)", async () => {
    mockGetSession.mockResolvedValue({ id: "s-1", userId: "user-1" });

    const result = await authenticateSyncRequest(
      makeRequest({ cookie: "narvik_session=valid" })
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.auth).toEqual({ kind: "user", userId: "user-1" });
    }
  });

  test("no credentials at all is rejected with 401", async () => {
    mockGetSession.mockResolvedValue(null);

    const result = await authenticateSyncRequest(makeRequest());

    expect(result).toEqual({
      ok: false,
      status: 401,
      body: { error: "Unauthorized" },
    });
  });
});

describe("resolveSyncScope", () => {
  test("device tokens sync at merchant scope only", async () => {
    const matched = await resolveSyncScope("merchant-1", {
      kind: "device",
      device: tabletDevice,
    });
    expect(matched).toEqual({
      ok: true,
      scope: {
        scopeId: "merchant-1",
        merchantId: "merchant-1",
        scopeType: "merchant",
      },
    });

    const mismatched = await resolveSyncScope("outlet-1", {
      kind: "device",
      device: tabletDevice,
    });
    expect(mismatched).toEqual({
      ok: false,
      status: 403,
      body: { error: "Scope not allowed for this device" },
    });
  });

  test("staff-bound device syncs at merchant scope only", async () => {
    const matched = await resolveSyncScope("merchant-1", {
      kind: "device",
      device: phoneDevice,
    });
    expect(matched).toEqual({
      ok: true,
      scope: {
        scopeId: "merchant-1",
        merchantId: "merchant-1",
        scopeType: "merchant",
      },
    });

    const mismatched = await resolveSyncScope("outlet-1", {
      kind: "device",
      device: phoneDevice,
    });
    expect(mismatched).toEqual({
      ok: false,
      status: 403,
      body: { error: "Scope not allowed for this device" },
    });
  });

  test("user auth resolves merchant scope directly", async () => {
    mockSelect.mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([{ id: "merchant-1" }]),
        }),
      }),
    });

    const result = await resolveSyncScope("merchant-1", {
      kind: "user",
      userId: "user-1",
    });

    expect(result).toEqual({
      ok: true,
      scope: {
        scopeId: "merchant-1",
        merchantId: "merchant-1",
        scopeType: "merchant",
      },
    });
  });
});
